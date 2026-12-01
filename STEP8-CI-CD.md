# Step 8. CI/CD: git push 한 번으로 자동 배포

> 예상 시간: 2~4시간 (처음이면 디버깅 시간이 대부분이에요)
> 전제: Step 6 완료 (EC2에서 `~/app`의 compose로 서비스가 돌고 있음)

## 목표

지금은 배포할 때 이걸 손으로 해요.

```
[맥] 빌드 → push → [서버 접속] 태그 수정 → docker compose up -d
```

이걸 **GitHub에 코드를 push하면 자동으로** 하게 만들 거예요.

```
git push → [GitHub Actions] 빌드 → Docker Hub push → EC2에 SSH 접속 → 새 태그로 up -d
```

- **CI** (Continuous Integration): push할 때마다 자동으로 빌드하기
- **CD** (Continuous Deployment): 빌드한 결과를 자동으로 배포하기

GitHub Actions는 GitHub가 빌려주는 리눅스 서버(러너)에서 내가 적은 명령을 실행해 주는 서비스예요. 러너는 **amd64**라서 Step 5의 아키텍처 문제가 자연스럽게 사라져요.

---

## 8-0. 프로젝트가 GitHub에 올라가 있는지 확인 (맥)

프로젝트는 GitHub 저장소 `DockerStudy`(로컬 `~/Documents/github/DockerStudy`)로 옮겨 둔 상태예요. 워크플로는 **저장소 루트**를 기준으로 동작하니까, 아래 구조가 맞는지 확인하세요.

```
DockerStudy/              ← 저장소 루트
├── .github/workflows/    ← 8-5에서 만들 폴더
├── frontend/
├── sample-app/
└── docker-compose.yml
```

### ① 루트 `.gitignore` 확인

`DockerStudy/.gitignore`에 아래 내용이 있어야 해요. 없으면 만드세요.

```
.env*
*.pem
.DS_Store
.vscode/
```

`frontend/`와 `sample-app/`에는 각자의 `.gitignore`가 이미 있어요 (`node_modules`, `build` 등). 루트 파일은 **비밀 값과 키 파일이 실수로 올라가는 걸 막는** 용도예요.

### ② 모든 파일이 커밋, push됐는지 확인

```bash
cd ~/Documents/github/DockerStudy
```

```bash
git status
```

`nothing to commit, working tree clean`이 나오고, GitHub 웹에서 `frontend/`, `sample-app/` 폴더가 보이면 준비 끝이에요.

아직 커밋 안 된 파일이 있다면 이렇게 하세요.

```bash
git add .
```

```bash
git status
```

목록에 `.env`, `.pem`, `node_modules`, `build`가 **없는지** 꼭 확인하세요. 있으면 `.gitignore`를 고친 다음 다시 `git add .`를 하세요.

```bash
git commit -m "Docker 배포 연습 프로젝트"
```

```bash
git push
```

### ③ 저장소 공개 범위 확인

GitHub 저장소 → **Settings** → 맨 아래 **Danger Zone**에서 public인지 private인지 확인하세요. 코드에 비밀 값은 없지만, 배포 설정(서버 경로, 이미지 이름)이 다 보이니 **private을 추천**해요. Secrets(8-4)는 public 저장소에서도 값이 노출되지 않아요.

---

## 8-1. 서버 compose 파일이 태그를 `.env`에서 읽게 바꾸기 (서버)

지금은 태그가 compose 파일에 `:1.0`으로 박혀 있어요. 자동 배포가 태그를 쉽게 바꿀 수 있게 **`.env`로 빼요.**

```bash
cd ~/app
```

**`.env`에 한 줄 추가**

```bash
echo 'TAG=1.0' >> .env
```

**`docker-compose.yml`의 이미지 두 줄 수정**

```bash
nano docker-compose.yml
```

```yaml
  backend:
    image: <아이디>/sample-backend:${TAG}
  ...
  frontend:
    image: <아이디>/sample-frontend:${TAG}
```

그대로 잘 뜨는지 확인하세요 (TAG=1.0이니 바뀌는 게 없어야 정상이에요).

```bash
docker compose up -d
```

```bash
docker compose ps
```

이제 **배포 = `.env`의 `TAG` 값을 바꾸고 `up -d`** 가 됐어요. 롤백도 `TAG`만 이전 값으로 돌리면 돼요.

---

## 8-2. 자동 배포용 SSH 키 만들기 (맥)

GitHub Actions가 서버에 접속하려면 키가 필요해요. AWS에서 받은 `.pem`을 쓸 수도 있지만, **배포 전용 키를 따로 만드는 걸** 추천해요. 나중에 이 키만 따로 폐기할 수 있으니까요.

```bash
ssh-keygen -t ed25519 -f ~/.ssh/github-deploy -N "" -C "github-actions-deploy"
```

파일이 두 개 생겨요.

| 파일 | 역할 | 어디에 둘까 |
|---|---|---|
| `~/.ssh/github-deploy.pub` | 공개키 (자물쇠) | **서버**에 등록 |
| `~/.ssh/github-deploy` | 개인키 (열쇠) | **GitHub Secrets**에 등록. 그 외 어디에도 올리지 마세요 |

**공개키를 서버에 등록하기.** 공개키 내용을 출력해서 복사하세요.

```bash
cat ~/.ssh/github-deploy.pub
```

**서버에서** 실행하세요 (`<공개키 내용>`에 방금 복사한 한 줄을 넣으세요).

```bash
echo '<공개키 내용>' >> ~/.ssh/authorized_keys
```

**맥에서** 새 키로 접속되는지 테스트하세요.

```bash
ssh -i ~/.ssh/github-deploy ubuntu@<퍼블릭IP> "echo ok"
```

`ok`가 나오면 성공이에요.

---

## 8-3. 보안 그룹: GitHub에서 SSH 접속 허용 ⚠️

지금 SSH(22)는 **내 IP**만 허용돼 있어요. GitHub Actions 러너는 매번 IP가 달라서 이대로는 접속할 수 없어요.

**가장 간단한 방법**: SSH 규칙의 소스를 `0.0.0.0/0`(Anywhere-IPv4)으로 바꾸기.

- 대신 **키 없이는 로그인할 수 없다**는 점에 기대는 거예요. Ubuntu EC2는 기본으로 비밀번호 로그인이 꺼져 있어서 키 파일이 있어야만 들어올 수 있어요.
- 확인: 서버에서 아래 명령이 `passwordauthentication no`를 출력하면 비밀번호 로그인이 꺼져 있는 거예요.
  ```bash
  sudo sshd -T | grep passwordauthentication
  ```
- 무작위 로그인 시도는 계속 들어오지만 키가 없으면 실패해요. 연습용이나 개인 프로젝트에서는 많이 쓰는 방식이에요.

> 더 안전한 방법(나중에): 워크플로에서 AWS CLI로 **러너의 IP만 잠깐 보안 그룹에 추가했다가 배포 후 지우는** 방식이 있어요. AWS 접근 키(IAM)를 따로 만들어야 해서 단계가 늘어나요.

---

## 8-4. GitHub Secrets 등록

비밀 값은 워크플로 파일에 직접 적지 않고 **Secrets**에 넣어요. 저장소 → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**

| 이름 | 값 |
|---|---|
| `DOCKERHUB_USERNAME` | Docker Hub 아이디 |
| `DOCKERHUB_TOKEN` | Docker Hub **Read & Write** Access Token (서버용 Read-only 토큰과 별도로 새로 만드세요) |
| `EC2_HOST` | EC2 퍼블릭 IP |
| `EC2_SSH_KEY` | `~/.ssh/github-deploy` (**`.pub` 아닌 쪽**) 파일 내용 전체 |

`EC2_SSH_KEY` 값은 이렇게 복사하세요. `-----BEGIN`부터 `-----END ...-----`까지 **전부** 붙여 넣어야 해요.

```bash
pbcopy < ~/.ssh/github-deploy
```

(`pbcopy`는 파일 내용을 맥 클립보드로 복사하는 명령이에요.)

---

## 8-5. 워크플로 파일 작성 (맥)

`DockerStudy/.github/workflows/deploy.yml` (저장소 루트 기준 경로예요. 다른 위치에 두면 GitHub가 인식하지 못해요)

```yaml
name: deploy

on:
  push:
    branches: [main]

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - name: 코드 가져오기
        uses: actions/checkout@v4

      - name: buildx 준비
        uses: docker/setup-buildx-action@v3

      - name: Docker Hub 로그인
        uses: docker/login-action@v3
        with:
          username: ${{ secrets.DOCKERHUB_USERNAME }}
          password: ${{ secrets.DOCKERHUB_TOKEN }}

      - name: backend 빌드 & push
        uses: docker/build-push-action@v6
        with:
          context: ./sample-app
          platforms: linux/amd64
          push: true
          tags: ${{ secrets.DOCKERHUB_USERNAME }}/sample-backend:${{ github.sha }}
          cache-from: type=gha,scope=backend
          cache-to: type=gha,mode=max,scope=backend

      - name: frontend 빌드 & push
        uses: docker/build-push-action@v6
        with:
          context: ./frontend
          platforms: linux/amd64
          push: true
          tags: ${{ secrets.DOCKERHUB_USERNAME }}/sample-frontend:${{ github.sha }}
          cache-from: type=gha,scope=frontend
          cache-to: type=gha,mode=max,scope=frontend

      - name: EC2에 배포
        run: |
          mkdir -p ~/.ssh
          echo "${{ secrets.EC2_SSH_KEY }}" > ~/.ssh/deploy_key
          chmod 600 ~/.ssh/deploy_key
          ssh -i ~/.ssh/deploy_key -o StrictHostKeyChecking=accept-new ubuntu@${{ secrets.EC2_HOST }} \
            "cd ~/app \
             && sed -i 's/^TAG=.*/TAG=${{ github.sha }}/' .env \
             && docker compose pull \
             && docker compose up -d \
             && docker image prune -f"
```

### 한 단계씩 보기

| 단계 | 하는 일 | 손으로 할 때와 비교 |
|---|---|---|
| `on: push: branches: [main]` | main 브랜치에 push될 때 실행 | 내가 "배포하자"고 마음먹는 순간 |
| `checkout` | 러너에 내 코드를 받아 와요 | 맥의 프로젝트 폴더 |
| `setup-buildx`, `login` | buildx 준비, Docker Hub 로그인 | `docker login` |
| `build-push-action` | 빌드하고 push | `docker buildx build ... --push` |
| `tags: ...:${{ github.sha }}` | **커밋 해시**를 태그로 써요 | `1.0`, `1.1` 직접 정하기 |
| `cache-from/to: type=gha` | GitHub 쪽에 빌드 캐시를 저장해요. 러너는 매번 새 기계라서 이게 없으면 매번 처음부터 빌드해요 | 맥의 로컬 캐시 |
| EC2에 배포 | SSH로 접속해서 `.env`의 TAG를 바꾸고 pull, up | 서버 접속 후 손으로 수정 |
| `docker image prune -f` | 이름표 없는 예전 이미지를 지워서 디스크를 아껴요 | 가끔 손으로 정리 |

**태그로 커밋 해시를 쓰는 이유**: 버전 번호를 사람이 매번 정하지 않아도 되고, 서버에 떠 있는 이미지가 **정확히 어느 커밋**인지 바로 알 수 있어요.

> `actions/checkout@v4` 같은 뒤의 숫자는 액션의 버전이에요. 작성 시점보다 새 버전이 나왔을 수 있으니, 각 액션의 GitHub 페이지에서 최신 메이저 버전을 확인하고 쓰세요.

---

## 8-6. 실행해 보기

```bash
git add .github
```

```bash
git commit -m "GitHub Actions 자동 배포 추가"
```

```bash
git push
```

GitHub 저장소 → **Actions** 탭에서 실행 과정을 실시간으로 볼 수 있어요. 각 단계를 클릭하면 로그가 펼쳐져요.

- 처음 실행은 캐시가 없어서 몇 분 걸려요.
- 모든 단계가 ✅ 초록색이면 성공이에요.

**서버에서 확인**

```bash
grep TAG ~/app/.env
```

방금 커밋의 해시가 보이면 자동 배포가 된 거예요. 브라우저에서 `http://<퍼블릭IP>`도 열어 보세요.

**진짜 자동인지 테스트**: `App.tsx`의 글자를 하나 바꾸고 커밋, push만 하세요. 서버에 접속하지 않고 몇 분 뒤 브라우저를 새로고침하면 바뀌어 있어야 해요.

---

## 8-7. 롤백하는 법

**방법 1: 서버에서 직접 (빠름)**

```bash
cd ~/app
```

```bash
nano .env
```

`TAG=`를 이전 커밋 해시로 바꾸고 저장하세요. 이전 해시는 GitHub의 커밋 목록이나 Docker Hub의 태그 목록에서 찾을 수 있어요.

```bash
docker compose up -d
```

**방법 2: git으로 (기록이 남음)**

```bash
git revert HEAD
```

```bash
git push
```

문제 있는 커밋을 되돌리는 새 커밋이 만들어지고, 그게 자동으로 배포돼요.

---

## 문제가 생겼을 때

| 증상 (Actions 로그) | 원인과 해결 |
|---|---|
| `denied: requested access to the resource is denied` | `DOCKERHUB_TOKEN`의 권한이 Read-only예요. **Read & Write** 토큰으로 바꾸세요 |
| `ssh: connect to host ... Connection timed out` | 8-3의 보안 그룹 SSH 규칙을 확인하세요 |
| `Permission denied (publickey)` | 8-2의 공개키가 서버 `authorized_keys`에 등록됐는지, `EC2_SSH_KEY`에 **개인키 전체**가 들어갔는지 확인하세요 |
| `Load key ... invalid format` | `EC2_SSH_KEY`를 붙여 넣을 때 앞뒤 줄이 잘렸어요. 8-4의 `pbcopy`로 다시 복사하세요 |
| 배포 단계는 성공인데 서버에서 `pull access denied` | 저장소가 private인데 서버에서 `docker login`을 안 했어요 |
| 서버를 중지했다가 켠 뒤로 배포 실패 | 퍼블릭 IP가 바뀌었어요. `EC2_HOST`를 수정하거나 Step 9의 탄력적 IP를 쓰세요 |
| `TAG` 변수 관련 경고 | 8-1에서 `.env`에 `TAG=` 줄을 추가했는지 확인하세요 |

---

## 다음에 해볼 것 (선택)

- **PR에서는 빌드만**: `on: pull_request`일 때는 빌드와 테스트만 하고 배포는 안 하게 나누기
- **테스트 추가**: 배포 전에 `./gradlew test`, `npm run lint`가 통과해야 배포되게 하기
- **바뀐 쪽만 빌드**: `paths` 필터로 frontend만 바뀌면 frontend만 빌드하기

---

> 이 문서의 명령어와 워크플로는 직접 실행해 보지 않은 상태로 작성했어요. GitHub와 Docker Hub의 메뉴 이름, 액션 버전은 바뀌었을 수 있어요.
