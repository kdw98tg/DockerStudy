# Step 9. 도메인 연결 + HTTPS

> 예상 시간: 1~2시간 (+ DNS 반영 대기)
> 비용: 도메인 구입비 (종류와 판매처에 따라 다름, 보통 연 단위 결제)
> 전제: Step 6 완료 (EC2에서 서비스가 돌고 있음)

## 목표

```
변경 전: http://13.125.xx.xx        (IP, 자물쇠 없음)
변경 후: https://myapp.com          (도메인, 자물쇠 있음)
```

## 구조: nginx 앞에 Caddy를 하나 더 세워요

```
브라우저 → :443 [caddy] HTTPS 처리 → [frontend: nginx] → /api → [backend] → [db]
           :80  [caddy] → https로 리다이렉트
```

HTTPS를 적용하는 방법은 여러 가지예요. 여기서는 **Caddy**를 써요.

| 방법 | 장점 | 단점 |
|---|---|---|
| **Caddy** (이 문서) | 도메인만 적으면 **인증서 발급과 자동 갱신을 알아서** 해요. 설정 파일이 3줄이에요 | nginx 앞에 컨테이너가 하나 더 생겨요 |
| nginx + certbot | 많이 쓰는 조합이라 자료가 많아요 | 인증서 발급, nginx 설정, 갱신 스케줄을 직접 맞춰야 해요 |

기존 frontend(nginx) 컨테이너는 **수정하지 않아요.** 앞에 문을 하나 더 다는 거예요.

---

## 9-1. 탄력적 IP(고정 IP) 붙이기 (AWS 콘솔)

도메인은 **IP 주소를 가리켜요.** 그런데 EC2의 퍼블릭 IP는 인스턴스를 중지했다 켜면 바뀌어요. 그러면 도메인이 엉뚱한 곳을 가리키게 돼요. 그래서 **바뀌지 않는 IP**를 붙여요.

1. EC2 → 왼쪽 메뉴 **네트워크 및 보안 → 탄력적 IP**
2. **탄력적 IP 주소 할당** → 기본값 그대로 **할당**
3. 방금 만든 IP 선택 → **작업 → 탄력적 IP 주소 연결**
4. 인스턴스: `docker-test` 선택 → **연결**

연결하면 인스턴스의 퍼블릭 IP가 이 탄력적 IP로 바뀌어요. 그래서 함께 고칠 게 있어요.

- 맥의 `~/.ssh/config`에 있는 `HostName`
- Step 8을 했다면 GitHub Secrets의 `EC2_HOST`

> ⚠️ 비용: 탄력적 IP도 퍼블릭 IPv4라서 시간당 요금이 나가요. **인스턴스에 연결하지 않은 채 남겨 둬도** 요금이 나가요. 연습이 끝나면 **연결 해제 → 릴리스**까지 하세요.

---

## 9-2. 도메인 구입

아무 판매처(등록 대행업체)에서 사도 돼요.

| 판매처 | 특징 |
|---|---|
| 가비아, 후이즈 등 국내 업체 | 한국어 지원, `.kr` / `.co.kr` 도메인 |
| Cloudflare Registrar | 원가에 가깝게 판매, DNS 관리 화면이 편해요 |
| AWS Route 53 | AWS 콘솔 안에서 다 처리할 수 있어요 |
| Namecheap, Porkbun 등 | 해외 업체, 다양한 도메인 |

- 처음 1년만 싸고 **갱신 가격이 비싼** 경우가 많아요. 갱신 가격도 같이 확인하세요.
- solvit에 쓸 도메인이 이미 있다면, 연습용으로는 **서브도메인**(예: `test.solvit.com`)을 써도 돼요. 새로 살 필요가 없어요.

---

## 9-3. DNS 설정: 도메인 → 탄력적 IP

구입한 판매처의 **DNS 관리** 화면에서 레코드를 추가하세요.

| 타입 | 이름(호스트) | 값 | TTL |
|---|---|---|---|
| **A** | `@` (도메인 자체, 예: `myapp.com`) | 탄력적 IP | 기본값 |
| **A** | `www` (선택) | 탄력적 IP | 기본값 |

- **A 레코드**: "이 이름은 이 IPv4 주소다"라는 뜻이에요.
- 서브도메인을 쓴다면 이름에 `test`처럼 적으면 돼요 (`test.solvit.com`).
- ⚠️ **Cloudflare**에서 DNS를 관리한다면 프록시 상태를 **DNS만(회색 구름)**으로 두세요. 주황 구름(프록시)이면 Cloudflare가 중간에서 HTTPS를 따로 처리해서 Caddy의 인증서 발급과 꼬일 수 있어요.

### 반영됐는지 확인 (맥)

```bash
dig +short myapp.com
```

탄력적 IP가 나오면 반영된 거예요. 아무것도 안 나오면 몇 분 뒤에 다시 해 보세요. **반영되기 전에 다음 단계로 가면 인증서 발급이 실패해요.**

---

## 9-4. 보안 그룹에 443 열기 (AWS 콘솔)

EC2 → 인스턴스 → **보안** 탭 → 보안 그룹 → **인바운드 규칙 편집** → **규칙 추가**

| 유형 | 포트 | 소스 |
|---|---|---|
| **HTTPS** | 443 | Anywhere-IPv4 (`0.0.0.0/0`) |

**80번 규칙은 지우지 마세요.** 이유는 두 가지예요.

- 인증서를 발급할 때 Let's Encrypt가 80번으로 "이 도메인이 정말 당신 서버인지" 확인해요.
- `http://`로 들어온 사람을 `https://`로 넘겨 줘야 해요.

---

## 9-5. Caddyfile 만들기 (서버)

```bash
cd ~/app
```

```bash
nano Caddyfile
```

`myapp.com`을 본인 도메인으로 바꾸세요.

```
myapp.com {
    reverse_proxy frontend:80
}
```

이게 전부예요. 이 세 줄로 Caddy가 해 주는 일이에요.

1. `myapp.com`용 HTTPS 인증서를 **Let's Encrypt에서 무료로 발급**
2. 만료되기 전에 **자동 갱신**
3. `http://`로 들어오면 `https://`로 **자동 리다이렉트**
4. 들어온 요청을 `frontend` 컨테이너(nginx)의 80번으로 전달

`www`도 쓰려면 첫 줄을 `myapp.com, www.myapp.com {`으로 바꾸세요.

---

## 9-6. docker-compose.yml 수정 (서버)

```bash
nano docker-compose.yml
```

**① frontend의 `ports` 삭제.** 이제 바깥에서 들어오는 입구는 caddy예요.

```yaml
  frontend:
    image: <아이디>/sample-frontend:${TAG}
    # ports: 부분 삭제
    depends_on:
      - backend
    restart: unless-stopped
```

**② caddy 서비스 추가** (`services:` 아래, frontend 다음)

```yaml
  caddy:
    image: caddy:2
    ports:
      - "80:80"
      - "443:443"
    volumes:
      - ./Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on:
      - frontend
    restart: unless-stopped
```

**③ 맨 아래 `volumes:`에 두 줄 추가**

```yaml
volumes:
  pgdata:
  caddy_data:
  caddy_config:
```

**`caddy_data` 볼륨이 중요한 이유**: 발급받은 **인증서가 여기에 저장돼요.** 볼륨이 없으면 컨테이너를 새로 만들 때마다 인증서를 다시 발급받아요. Let's Encrypt는 같은 도메인의 **발급 횟수를 제한**해서, 반복하면 한동안 발급이 막혀요.

> Step 8의 TAG를 안 했다면 `${TAG}` 대신 지금 쓰고 있는 태그(예: `1.0`)를 그대로 두세요.

---

## 9-7. 실행 (서버)

```bash
docker compose up -d
```

caddy가 새로 생기고, frontend는 `ports`가 바뀌어서 다시 만들어져요.

인증서 발급 과정을 로그로 보세요.

```bash
docker compose logs -f caddy
```

`certificate obtained successfully` 같은 문구가 보이면 성공이에요. `Ctrl+C`로 빠져나오세요.

---

## 9-8. 확인 (맥 브라우저)

- `https://myapp.com` → 자물쇠 표시와 함께 화면이 보여야 해요.
- `http://myapp.com` → 자동으로 `https://`로 바뀌어야 해요.
- 자물쇠를 클릭해서 인증서를 보면 발급자가 **Let's Encrypt**(또는 ZeroSSL)로 나와요.

```bash
curl -I http://myapp.com
```

`308 Permanent Redirect`와 `Location: https://myapp.com/`이 보이면 리다이렉트도 정상이에요.

---

## 문제가 생겼을 때

| 증상 | 원인과 해결 |
|---|---|
| caddy 로그에 `challenge failed`, `timeout` | ① DNS가 아직 반영 안 됨 → `dig +short`로 확인 ② 보안 그룹 80번이 닫힘 → 9-4 확인 |
| caddy 로그에 `too many certificates`, `rateLimited` | 인증서를 너무 자주 발급받았어요. 한동안 기다려야 해요. `caddy_data` 볼륨을 지우지 마세요 |
| `ERR_SSL_PROTOCOL_ERROR` | 인증서가 아직 발급 중이거나 실패했어요. caddy 로그를 확인하세요 |
| 브라우저가 계속 로딩 | 보안 그룹에 443이 안 열렸어요 |
| 502 Bad Gateway | caddy는 정상인데 frontend가 죽었어요. `docker compose ps`, `docker compose logs frontend` |
| Cloudflare에서 `too many redirects` | 9-3의 Cloudflare 프록시를 **DNS만(회색 구름)**으로 바꾸세요 |
| `bind: address already in use` (80/443) | frontend의 `ports`를 안 지웠어요 (9-6 ①) |

---

## 연습이 끝나면 (비용 정리)

- 탄력적 IP: **연결 해제 → 릴리스** (안 하면 계속 과금돼요)
- 인스턴스: 중지 또는 종료
- 도메인: 자동 갱신이 켜져 있으면 다음 해에 결제돼요. 계속 안 쓸 거면 판매처에서 자동 갱신을 끄세요.

---

> 이 문서의 명령어는 직접 실행해 보지 않은 상태로 작성했어요. AWS 콘솔과 도메인 판매처의 메뉴 이름, Caddy 로그 문구는 버전에 따라 다를 수 있어요.
