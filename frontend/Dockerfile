# 이게 멀티스테이지 빌드 방식임
# Node로 프론트엔드를 빌드한 다음, 빌드 결과물만 Nginx에 넣어 서비스하는 방식임
# 이렇게 단계를 나누는 것을 멀티 스테이지 빌드라고 함

# --- 빌드용 ---
#FROM node:22-alpine AS build
# 변경 후
FROM --platform=$BUILDPLATFORM node:26-alpine AS build
# 작업 디렉터리를 app폴더로 설정함. 이후 명령은 이 위치를 기준으로 실행됨
WORKDIR /app 
# package.json, package-lock.json 을 복사해서 
# ./ 즉, app/ 폴더 아래로 이동
COPY package.json package-lock.json ./
# package-lock.json 에 기록된 버전대로 패키지 설치
# npm install 과 달리 잠금 파일을 수정하지 않고, 두 파일의 의존성 정보가 맞지 않으면 오류를 냄
RUN npm ci
# 왼쪽 . 은 내 컴퓨터의 빌드 컨텍스트인 frontend/
# 오른쪽 . 은 이미지 내부의 작업 디렉터리 /app/
# 이때, .dockerignore에 지정한 파일은 제외됨
COPY . .
# 빌드 수행
RUN npm run build

# --- 2단계: 실행용 (nginx에만 있는 가벼운 이미지) ---
FROM nginx:alpine
#nginx의 설정을 복사해서 기본 설정을 덮어씀
COPY nginx.conf /etc/nginx/conf.d/default.conf
# 빌드된 결과물이 /app/dist 에 있다고 치고, 그걸 nginx 루트 디렉터리인 html 로 이동
COPY --from=build /app/dist /usr/share/nginx/html