# ---- 1단계: 빌드 (JDK) ----
# 빌드에서는 jdk가 필요함
# jdk는 Java 코드 컴파일 가능, Java 실행 가능, 사용목적은 개발 및 빌드
# jre는 Java 코드 컴파일 불가능, Java 실행 가능, 사용목적은 실행 및 배포
# 그래서 둘 다 필요함
# FROM eclipse-temurin:25-jdk-noble AS build
# 변경 후
FROM --platform=$BUILDPLATFORM eclipse-temurin:25-jdk-noble AS build
WORKDIR /app
# 로컬 프로젝트의 Gradle 관련 파일들을 Docker 내부의 /app 에 복사
# gradlew: Gradle을 실행하는 스크립트
# settings.gradle: 프로젝트 이름 및 모듈 설정
# build.gradle: 의존성, 플러그인, 빌드 설정
COPY gradlew settings.gradle build.gradle ./
# Copy [내 컴퓨터의 경로] [Docker 내부의 경로]
# 내 컴퓨터의 gradle 폴더에 있는 내용을 app/gradle로 넣는거임
COPY gradle gradle
# 현재 디렉토리의 Gradle Wrapper를 실행
# Gradle Wrapper는 프로젝트에 저장된 Gradle 버전을 자동으로 내려받아서 실행해 주는 도구
# dependencies: 프로젝트의 의존성 정보를 확인하고 해석함
# --no-daemon: 상시 실행되는 Gradle 데몬을 사용하지 않도록 설정함
# gradle 데몬은 빌드가 끝나도 백그라운드에 남아서 다음 빌드를 기다리는 Java 프로세스 임
# --no-daemon은 다음 빌드를 위해서 데몬을 계속 유지하지 않겠다는 옵션임
# Docker 이미지 빌드 처럼 한번 빌드하고 끝내는 환경에서 자주 사용함
RUN ./gradlew dependencies --no-daemon
COPY src src
RUN ./gradlew bootJar --no-daemon

# --- 2단계 ---
# From 부터 다음 From 까지를 하나의 단계(스테이지) 라고 생각하면됨
# 그래서 1단계에서 별칭을 붙여서 2단계로 가져오는 작업을 하는거임
FROM eclipse-temurin:25-jre-noble
WORKDIR /app
# build 단계에서 만든 JAR 파일을 현재 단계로 가져와서 app.jar 이라는 이름으로 복사하는 코드
# 해당 단계의 어떤.jar 파일을 app.jar로 내 작업 디렉터리에 저장함
COPY --from=build /app/build/libs/*.jar app.jar
# 컨테이너 안의 8080포트를 사용한다는 것을 명시
# 다만 이 명령 자체가 서버의 포트를 설정하거나, 내 컴퓨터에서 접속할 수 있도록 포트를 연결하는건 아님
# 내 컴퓨터에서 접속하려면 컨테이너 실행시 -p로 연결함
# docker run -p 8080:8080 my-backend
EXPOSE 8080
# ENTRYPOINT
# 컨테이너가 시작될 때 실행할 명령을 지정함
# 아래 터미널 명령과 같은 의미임
# java -jar app.jar
# Run과 다른 점은 RUN은 이미지 빌드 중에 실행되고
# EntryPoint는 그 이미지로 컨테이너를 시작할 때 실행됨
ENTRYPOINT ["java", "-jar", "app.jar"]
