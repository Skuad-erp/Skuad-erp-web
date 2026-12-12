# 웹 이미지(#83): 1단계 node로 빌드 → 2단계 nginx에 빌드 결과(dist)만 담음.
# 팀 서비스(Item)처럼 실행 이미지에는 빌드 도구를 넣지 않고, root가 아닌 사용자로 실행

# 1단계: 타입 검사와 번들(npm run build = tsc -b && vite build). Vite 8이 Node 22.12 이상이라 22
FROM node:22-alpine AS builder
WORKDIR /app

# 의존성 목록만 먼저 복사: package*.json이 그대로면 npm ci 층을 캐시에서 다시 씀(소스만 바뀐 빌드가 빨라짐)
COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Gateway 주소. 비우면(기본) 상대 주소 /api로 부르고, 아래 nginx가 Gateway로 넘김(같은 출처, 웹 인증 쿠키 설계 ①).
# 번들에 문자열로 박히는 값이라 비밀 값은 넣지 않음. .env 파일은 .dockerignore로 빼서 이 값만 빌드에 들어감
ARG VITE_API_BASE_URL=
ENV VITE_API_BASE_URL=${VITE_API_BASE_URL}
RUN npm run build

# 2단계: 정적 파일과 /api 프록시만 하는 nginx. unprivileged 이미지는 root가 아닌 nginx 사용자로 뜨고,
# 1024 아래 포트(80)는 root만 열 수 있어 8080을 씀(팀 서비스 컨테이너 포트와 같음).
# 경로는 nginx/: 옛 경로 nginxinc/는 Docker Hub에서 보관(archived) 처리돼 보안 패치가 더 올라오지 않음(PR #84 리뷰)
FROM nginx/nginx-unprivileged:stable-alpine

# 공식 이미지는 시작할 때 /etc/nginx/templates/*.template 안의 ${환경 변수}를 채워 /etc/nginx/conf.d에 설정을 만듦.
# Gateway 주소를 빌드가 아니라 실행 때 넣어서, 같은 이미지를 Compose, EC2, ECS에서 그대로 씀
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
# Gateway 주소 기본값: Infra Compose의 서비스 이름과 컨테이너 포트. 다른 곳에서는 실행할 때 덮어씀(끝에 / 없이)
ENV API_UPSTREAM=http://gateway:8080
# 시작할 때 컨테이너의 /etc/resolv.conf에서 DNS 서버 주소를 꺼내 NGINX_LOCAL_RESOLVERS로 설정 틀에 채움(공식 이미지의
# 15-local-resolvers.envsh). nginx가 Gateway 이름을 요청 때 다시 찾는 데 씀. 주소를 직접 쓰지 않아 Compose와 ECS에서 같은 이미지
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1

COPY --from=builder /app/dist /usr/share/nginx/html

EXPOSE 8080
