# Step 6. EC2에 배포하기

## 시작 전 체크리스트

- [ ] Step 5 완료: Docker Hub에 `<아이디>/sample-backend:1.0`, `<아이디>/sample-frontend:1.0`이 올라가 있음
- [ ] 두 이미지가 `linux/amd64`로 빌드됨 (맥에서 확인)
  ```bash
  docker buildx imagetools inspect <아이디>/sample-backend:1.0
  ```
- [ ] AWS 계정 있음

이 문서의 `<아이디>`는 본인 Docker Hub 아이디, `<퍼블릭IP>`는 EC2 퍼블릭 IPv4 주소로 바꿔서 쓰세요.

```
[맥] 이미 push 완료 → [Docker Hub] → pull → [EC2] docker compose up
```

서버에서는 **빌드하지 않아요.** 만들어 둔 이미지를 받아서 실행만 해요.

---

## 6-1. EC2 인스턴스 만들기

AWS 콘솔 → EC2 → **인스턴스 시작**. 먼저 오른쪽 위 리전이 **서울(ap-northeast-2)**인지 확인하세요.

| 항목 | 선택 | 이유 |
|---|---|---|
| 이름 | `docker-test` 등 자유 | |
| AMI (OS) | **Ubuntu Server 24.04 LTS** | 자료가 가장 많아요 |
| 아키텍처 | **64비트(x86)** ⚠️ | amd64로 빌드했으니 맞춰야 해요. `Arm`을 고르면 `exec format error`가 나요 |
| 인스턴스 유형 | **"프리 티어 사용 가능"** 표시가 있는 것 (t2.micro / t3.micro) | `t4g`로 시작하는 건 ARM이라 안 돼요 |
| 키 페어 | **새 키 페어 생성** → RSA, `.pem` | 서버 접속 열쇠예요. **다시 받을 수 없으니** 잘 보관하세요 |
| 스토리지 | 8GB → **20GB** 정도 | 이미지 몇 개만 받아도 8GB는 금방 차요 |

**보안 그룹 (서버 방화벽)**

| 규칙 | 소스 | 의미 |
|---|---|---|
| SSH (22) | **내 IP** | 나만 서버에 접속할 수 있게 |
| HTTP (80) | 위치 무관 (0.0.0.0/0) | 누구나 웹페이지를 볼 수 있게 |

5432(DB)와 8080(backend)은 **열지 마세요.** 바깥으로 열린 입구는 nginx(80번) 하나뿐이에요. 로컬(Step 4) 구조가 서버에서도 그대로 보안 설계가 돼요.

인스턴스가 만들어지면 상세 화면에서 **퍼블릭 IPv4 주소**를 복사해 두세요.

---

## 6-2. 서버 접속 (맥 터미널)

`.pem` 파일이 있는 폴더에서 실행하세요.

```bash
chmod 400 내키.pem
```

```bash
ssh -i 내키.pem ubuntu@<퍼블릭IP>
```

- `chmod 400`: 키 파일을 나만 읽을 수 있게 해요. 권한이 넓으면 ssh가 `UNPROTECTED PRIVATE KEY FILE` 에러를 내면서 접속을 거부해요.
- `ubuntu`: Ubuntu AMI의 기본 사용자 이름이에요.
- 처음 접속할 때 `Are you sure you want to continue connecting?`라고 물으면 `yes`를 입력하세요.

프롬프트가 `ubuntu@ip-172-...:~$`로 바뀌면 **지금부터 입력하는 명령은 서버에서 실행돼요.**

---

## 6-3. Docker 설치 (서버)

Docker 공식 설치 스크립트를 써요.

```bash
curl -fsSL https://get.docker.com | sudo sh
```

```bash
sudo usermod -aG docker ubuntu
```

```bash
exit
```

- `usermod`: `sudo` 없이 `docker` 명령을 쓸 수 있게 `ubuntu` 사용자를 docker 그룹에 추가해요.
- 그룹 변경은 **다시 로그인해야 적용돼요.** `exit`로 나갔다가 6-2의 `ssh` 명령으로 다시 접속하세요.

다시 접속한 다음 확인하세요.

```bash
docker compose version
```

버전이 나오면 설치 완료예요. (맥의 Docker Desktop과 달리 서버에는 Docker 엔진만 설치돼요.)

---

## 6-4. 스왑 메모리 추가 (서버) ⚠️ 중요

프리티어 서버는 메모리가 **1GB**예요. Spring + Postgres + nginx를 같이 띄우면 메모리가 부족해서 backend가 **아무 에러 메시지 없이 죽는** 일이 자주 생겨요. 디스크 일부를 메모리처럼 쓰는 스왑을 2GB 추가하세요.

```bash
sudo fallocate -l 2G /swapfile
```

```bash
sudo chmod 600 /swapfile
```

```bash
sudo mkswap /swapfile
```

```bash
sudo swapon /swapfile
```

```bash
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

마지막 줄은 재부팅해도 스왑이 유지되게 하는 설정이에요. 확인은 이렇게 하세요.

```bash
free -h
```

`Swap: 2.0Gi`가 보이면 돼요.

---

## 6-5. 서버용 파일 3개 만들기 (서버)

```bash
mkdir ~/app && cd ~/app
```

파일은 `nano`로 만들어요. `nano 파일이름`으로 열고, 붙여 넣은 뒤 `Ctrl+O` → `Enter`(저장) → `Ctrl+X`(종료)를 누르면 돼요.

### ① `.env`: 비밀 값을 모아 두는 파일

```bash
nano .env
```

```
DB_NAME=app
DB_USER=app
DB_PASSWORD=여기에-길고-복잡한-비밀번호
```

저장한 뒤 나만 읽을 수 있게 권한을 바꾸세요.

```bash
chmod 600 .env
```

진짜 서버라서 비밀번호를 `app`으로 두면 안 돼요. 이 파일은 **서버에만** 두고 git이나 이미지에는 절대 넣지 마세요.

### ② `init.sql`: 빈 DB에 테이블 자동 생성

서버의 DB는 비어 있어서 memo 테이블이 없어요. Step 2에서 손으로 했던 테이블 생성을 자동으로 하게 만들 거예요.

```bash
nano init.sql
```

```sql
CREATE TABLE memo (id serial PRIMARY KEY, content text);
INSERT INTO memo (content) VALUES ('EC2에서 첫 데이터');
```

Postgres 이미지는 `/docker-entrypoint-initdb.d/` 폴더에 있는 `.sql` 파일을 **DB를 처음 만들 때 한 번만** 실행해요. Step 2의 "환경변수는 볼륨이 비어 있을 때 한 번만 적용된다"와 같은 규칙이에요.

### ③ `docker-compose.yml`

```bash
nano docker-compose.yml
```

`<아이디>`는 본인 Docker Hub 아이디로 바꾸세요.

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      POSTGRES_DB: ${DB_NAME}
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./init.sql:/docker-entrypoint-initdb.d/init.sql:ro
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${DB_USER} -d ${DB_NAME}"]
      interval: 5s
      retries: 10
    restart: unless-stopped

  backend:
    image: <아이디>/sample-backend:1.0
    environment:
      DB_HOST: db
      DB_NAME: ${DB_NAME}
      DB_USER: ${DB_USER}
      DB_PASSWORD: ${DB_PASSWORD}
    depends_on:
      db:
        condition: service_healthy
    restart: unless-stopped

  frontend:
    image: <아이디>/sample-frontend:1.0
    ports:
      - "80:80"
    depends_on:
      - backend
    restart: unless-stopped

volumes:
  pgdata:
```

### 로컬 compose(Step 4)와 달라진 점

| 로컬 (Step 4) | 서버 (Step 6) | 이유 |
|---|---|---|
| `build: ./sample-app` | `image: <아이디>/sample-backend:1.0` | 서버에는 소스코드가 없어요. 이미지를 받아서 실행만 해요 |
| 비밀번호를 파일에 직접 적음 | `${DB_PASSWORD}` | compose가 같은 폴더의 `.env`를 자동으로 읽어서 채워 줘요. compose 파일은 공개돼도 괜찮게 만들어요 |
| `external: true` | 일반 볼륨 | 서버에는 기존 볼륨이 없으니 compose가 새로 만들게 해요 |
| 없음 | `init.sql` 마운트 | 빈 DB에 테이블을 자동으로 만들어요 |
| 없음 | `restart: unless-stopped` | 컨테이너가 죽거나 서버가 재부팅돼도 **자동으로 다시 떠요.** 서버에서는 필수예요 |

backend에 넘기는 `DB_NAME`, `DB_USER`, `DB_PASSWORD`가 Step 3-2의 `${DB_PASSWORD:app}` 빈칸을 채워요. 같은 이미지가 로컬에서는 기본값 `app`으로, 서버에서는 `.env`의 비밀번호로 동작해요. **같은 이미지, 다른 설정.**

---

## 6-6. 실행 (서버)

Docker Hub 저장소가 private이면 먼저 로그인하세요. 서버용으로는 **Read-only Access Token**을 따로 만들어서 쓰는 걸 추천해요.

```bash
docker login
```

```bash
docker compose up -d
```

`build`가 없으니 이미지를 **pull**해서 바로 실행해요.

```bash
docker compose ps
```

세 서비스가 모두 `Up` 상태이고, db는 `(healthy)`여야 해요.

```bash
docker compose logs -f backend
```

`Started ...Application`이 나오면 `Ctrl+C`로 빠져나오세요.

---

## 6-7. 확인 (맥 브라우저)

```
http://<퍼블릭IP>
```

`EC2에서 첫 데이터`가 보이면 **배포 성공이에요.** 🎉 이 주소는 다른 사람 폰에서도 열려요.

---

## 6-8. 문제가 생겼을 때

| 증상 | 원인과 해결 |
|---|---|
| 브라우저가 계속 로딩하다 시간 초과 | 보안 그룹에 HTTP(80)가 안 열렸어요. EC2 → 인스턴스 → 보안 탭 → 인바운드 규칙을 확인하세요 |
| `exec format error` | 이미지와 서버의 CPU가 안 맞아요. 인스턴스가 x86인지, 이미지가 `linux/amd64`인지 확인하세요 |
| backend가 계속 재시작됨, `Exited (137)` | 메모리 부족이에요. `free -h`로 6-4 스왑이 적용됐는지 확인하세요 |
| `pull access denied` | private 저장소인데 로그인을 안 했거나, 이미지 이름에 오타가 있어요 |
| 화면은 뜨는데 목록이 비어 있음 / 502 | `docker compose logs backend`를 확인하세요. DB 비밀번호 문제라면, 처음 실행한 **뒤에** `.env`를 바꾼 경우예요. 볼륨에는 처음 비밀번호가 남아 있어요 |
| `relation "memo" does not exist` | `init.sql`은 볼륨이 비어 있을 때만 실행돼요. 파일을 나중에 추가했다면 `docker compose down -v`로 볼륨을 지우고 다시 `up -d`하세요 (**DB 데이터가 전부 삭제돼요**) |
| `ssh: Connection timed out` | 내 IP가 바뀌었어요(카페, 다른 와이파이 등). 보안 그룹의 SSH 규칙을 현재 IP로 수정하세요 |

---

## 6-9. 코드를 고쳤을 때 업데이트하는 흐름

**맥에서:** 새 태그로 빌드하고 push하세요.

```bash
docker buildx build --platform linux/amd64 -t <아이디>/sample-backend:1.1 --push ./sample-app
```

**서버에서:** `docker-compose.yml`의 태그를 `1.0`에서 `1.1`로 바꾸고 실행하세요.

```bash
docker compose up -d
```

바뀐 backend만 새로 받아서 교체돼요. 문제가 생기면 태그를 `1.0`으로 되돌리고 다시 `up -d`하면 **롤백**이 끝나요. `latest` 대신 버전 태그를 쓰는 이유가 이거예요.

---

## 6-10. ⚠️ 비용 관리

- 연습이 끝나면 인스턴스를 **중지(Stop)** 또는 **종료(Terminate)**하세요. 중지해도 디스크(EBS) 비용은 계속 나갈 수 있어요. 완전히 끝냈으면 종료하세요.
- 중지했다가 다시 시작하면 **퍼블릭 IP가 바뀌어요.** 고정 IP(탄력적 IP)도 조건에 따라 과금돼요.
- AWS 콘솔 → **Billing → Budgets**에서 예산 알림(예: 1달러)을 꼭 걸어 두세요.

---

## 다음에 해볼 것 (선택)

- **CI/CD**: GitHub Actions로 6-9의 "빌드 → push → 서버에서 태그 바꾸고 up"을 git push만으로 자동화
- **도메인 + HTTPS**: IP 대신 도메인 주소로 접속하고 HTTPS 적용
- **빌드 속도 개선**: Dockerfile 1단계(빌드용) `FROM` 줄에 `--platform=$BUILDPLATFORM`을 붙이면, 에뮬레이션 없이 맥 네이티브로 빌드돼서 amd64 빌드가 훨씬 빨라져요
  ```dockerfile
  FROM --platform=$BUILDPLATFORM eclipse-temurin:21-jdk AS build
  ```

---

> 이 문서의 명령어는 실제 서버에서 실행해 보지 않은 상태로 작성했어요. AWS 콘솔 메뉴 이름, 프리티어 인스턴스 유형, 요금 정책은 바뀌었을 수 있으니 화면과 다르면 콘솔을 기준으로 하세요.
