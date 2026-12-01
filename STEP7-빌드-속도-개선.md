# Step 7. 빌드 속도 개선

> 예상 시간: 10~20분
> 전제: Step 5에서 `docker buildx build --platform linux/amd64 ...`로 빌드하고 push해 봤음

## 왜 느렸을까

M 시리즈 맥은 ARM(arm64) CPU예요. `--platform linux/amd64`로 빌드하면 Docker가 **amd64 CPU를 흉내 내면서(에뮬레이션)** Dockerfile의 모든 단계를 실행해요. 특히 Gradle 빌드와 `npm ci`가 에뮬레이션 위에서 돌아서 느려요.

그런데 잘 생각해 보면

| 결과물 | CPU에 묶여 있나? |
|---|---|
| `app.jar` (Spring 빌드 결과) | ❌ JVM 바이트코드라서 어느 CPU에서나 같아요 |
| `dist/` (React 빌드 결과) | ❌ HTML, JS, CSS라서 어느 CPU에서나 같아요 |
| JRE, nginx (실행 단계 이미지) | ✅ CPU별로 실행 파일이 달라요 |

**빌드 단계는 맥의 네이티브(arm64)로 빠르게 돌리고, 최종 실행 이미지만 amd64로** 만들면 돼요. 멀티스테이지 구조라서 가능한 방법이에요.

---

## 7-1. 변경 전 빌드 시간 재기 (맥)

비교하려고 기록해 두는 거예요. 저장소 루트(`~/Documents/github/DockerStudy`)에서 실행하세요.

```bash
time docker buildx build --platform linux/amd64 --no-cache -t test-backend ./sample-app
```

- `time`: 명령이 끝나면 걸린 시간을 보여 줘요. 맨 아래의 `real` 값을 적어 두세요.
- `--no-cache`: 캐시 없이 처음부터 빌드해요. 공정하게 비교하려고 붙인 거예요.

---

## 7-2. backend Dockerfile 수정

`sample-app/Dockerfile`에서 **1단계(빌드용) `FROM` 줄만** 바꾸세요. **이미지 이름과 버전은 지금 쓰고 있는 그대로** 두고, 앞에 `--platform=$BUILDPLATFORM`만 끼워 넣는 거예요.

```dockerfile
# 변경 전 (예: Java 25 프로젝트)
FROM eclipse-temurin:25-jdk-noble AS build

# 변경 후
FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk-noble AS build
```

⚠️ JDK 버전은 `build.gradle`의 `languageVersion = JavaLanguageVersion.of(XX)`과 **반드시 같아야 해요.** 다르면 `./gradlew` 단계에서 `exit code: 1`로 빌드가 실패해요.

2단계(실행용 JRE `FROM` 줄)는 **그대로 두세요.** 실행 이미지는 목표 플랫폼(amd64)이어야 하니까요.

- `$BUILDPLATFORM`: **빌드를 실행하는 기계의 플랫폼**이에요. 맥에서는 `linux/arm64`예요. 따로 선언하지 않아도 BuildKit이 자동으로 채워 줘요.
- 2단계처럼 `--platform`을 안 쓰면 `--platform linux/amd64`로 지정한 **목표 플랫폼**을 따라가요.

---

## 7-3. frontend Dockerfile 수정

`frontend/Dockerfile`도 1단계만 바꾸세요. Node 버전 숫자는 지금 쓰고 있는 걸 그대로 두면 돼요.

```dockerfile
# 변경 전
FROM node:26-alpine AS build

# 변경 후
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
```

2단계(`FROM nginx:alpine`)는 그대로 둬요.

> `npm ci`가 설치하는 esbuild, rollup의 네이티브 바이너리는 이제 arm64용이 돼요. 그래도 괜찮아요. 이 바이너리들은 **빌드할 때만** 쓰이고, 최종 이미지에는 `dist/`만 복사되니까요.

---

## 7-4. 변경 후 빌드 시간 재기

```bash
time docker buildx build --platform linux/amd64 --no-cache -t test-backend ./sample-app
```

7-1의 `real` 값과 비교해 보세요. 이전보다 훨씬 짧게 나오는 게 보통이에요.

최종 이미지가 여전히 amd64인지도 확인하세요. **이게 amd64가 아니면 서버에서 `exec format error`가 나요.**

```bash
docker image inspect test-backend --format '{{.Os}}/{{.Architecture}}'
```

`linux/amd64`가 나오면 성공이에요.

확인용 이미지는 지워도 돼요.

```bash
docker rmi test-backend
```

---

## 7-5. (선택) 맥과 서버 둘 다 되는 이미지 만들기

빌드 단계가 빨라졌으니 **arm64와 amd64를 한 번에** 만드는 것도 부담이 적어요.

```bash
docker buildx build --platform linux/amd64,linux/arm64 -t <아이디>/sample-backend:1.2 --push ./sample-app
```

- 같은 태그 아래에 두 플랫폼 이미지가 같이 올라가요.
- `docker pull`을 하면 각 기계가 **자기 CPU에 맞는 것**을 알아서 받아 가요. 맥에서도 EC2에서도 같은 이미지 이름을 쓸 수 있어요.
- 확인:
  ```bash
  docker buildx imagetools inspect <아이디>/sample-backend:1.2
  ```
  `Platform:` 줄에 `linux/amd64`와 `linux/arm64`가 둘 다 나와요.

---

## 7-6. (선택) 의존성 다운로드도 캐시하기

코드를 고칠 때마다 Gradle과 npm이 라이브러리를 다시 받는 게 느리다면 **캐시 마운트**를 쓸 수 있어요. 빌드 사이에 다운로드 폴더를 유지해 주는 기능이에요.

**backend** (1단계의 `RUN` 두 줄)

```dockerfile
RUN --mount=type=cache,target=/root/.gradle ./gradlew dependencies --no-daemon
COPY src src
RUN --mount=type=cache,target=/root/.gradle ./gradlew bootJar --no-daemon
```

**frontend** (1단계의 `npm ci` 줄)

```dockerfile
RUN --mount=type=cache,target=/root/.npm npm ci
```

- 레이어 캐시는 `build.gradle`이 바뀌면 통째로 무효가 돼요. 캐시 마운트는 그래도 **이미 받은 라이브러리를 재사용**해요.
- 캐시 폴더는 이미지에 들어가지 않아요. 이미지 크기는 그대로예요.

---

## 문제가 생겼을 때

| 증상 | 원인과 해결 |
|---|---|
| 서버에서 `exec format error` | 2단계(실행용) `FROM`에도 `--platform=$BUILDPLATFORM`을 붙였어요. **1단계에만** 붙여야 해요 |
| 빌드가 여전히 느림 | 수정한 줄이 1단계가 맞는지 확인하세요. `AS build`가 붙은 줄이에요 |
| `--mount` 문법 에러 | Dockerfile 맨 위에 `# syntax=docker/dockerfile:1`을 추가해 보세요 |

---

> 이 문서의 명령어는 직접 실행해 보지 않은 상태로 작성했어요. 빌드 시간 차이는 맥 사양과 네트워크에 따라 달라요.
