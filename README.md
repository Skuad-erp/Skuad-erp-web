# SKUad ERP — 웹 프론트엔드

현대 파츠 통합 부품 ERP의 웹 화면(본사 · 지점 공용).

## 스택
React 19 · TypeScript 6 · Vite 8 · React Router 8 · TanStack Query 5 · Tailwind CSS 4

## 실행
```bash
npm install
cp .env.example .env.local   # Windows PowerShell: Copy-Item .env.example .env.local
npm run dev                  # http://localhost:5173
```

## 명령어
| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사 + 빌드 |
| `npm run lint` | 린트 |

## 배포 (Docker 이미지)
웹은 nginx 이미지 하나로 배포한다(#83). 빌드한 화면(dist)을 내주고, `/api`로 시작하는 요청은 Gateway로 넘긴다.
화면과 API가 같은 출처가 되어 웹 Refresh 쿠키(SameSite=Strict)가 실린다.

### 환경 변수
| 이름 | 넣는 때 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `API_UPSTREAM` | 실행(`docker run -e`, Compose `environment`) | `http://gateway:8080` | `/api` 요청을 넘길 Gateway 주소. 끝에 `/`를 붙이지 않는다(붙이면 모든 요청이 `/`로 넘어감) |
| `VITE_API_BASE_URL` | 빌드(`docker build --build-arg`) | 빈 값 | 비우면 같은 출처 `/api`로 부른다. 번들에 문자열로 박히므로 비밀 값 금지. 보통 바꾸지 않는다 |

`.env`, `.env.local`은 이미지 빌드에 들어가지 않는다(`.dockerignore`). 로컬 개발 설정이 운영 번들에 섞이지 않게 하려고.

### 로컬에서 띄워 보기
```bash
docker build -t skuad-web:local .
# 로컬 Compose Gateway(127.0.0.1:18080)에 붙일 때. host.docker.internal은 Docker Desktop에서 내 PC를 가리킨다
docker run --rm -p 127.0.0.1:18081:8080 -e API_UPSTREAM=http://host.docker.internal:18080 skuad-web:local
```
- 화면: http://localhost:18081 (http에서는 localhost와 127.0.0.1에서만 Secure 쿠키가 저장된다)
- 상태 확인: http://localhost:18081/healthz → `ok`
- nginx는 `API_UPSTREAM`의 호스트 이름을 요청 때 DNS로 찾는다(찾은 IP는 10초만 씀). 찾지 못하면 컨테이너는 뜨지만 `/api` 요청이 502이고, 로그에 `could not be resolved`가 남는다.
- 그래서 `/etc/hosts`에만 있는 이름(`docker run --add-host`, Compose `extra_hosts`)은 찾지 못한다. DNS 이름이나 IP를 쓴다.

### CI와 이미지
- main으로 가는 PR: 린트, 타입 검사와 빌드, 이미지가 만들어지는지 확인(GHCR에 올리지 않음)
- main에 머지: `ghcr.io/skuad-erp/web:<커밋 SHA>` 발행. Infra의 `.env.images`에 `WEB_VERSION=<그 SHA>`로 넣는다

### Infra Compose에 붙일 때 (예시)
Compose 파일은 Infra 레포에 있다. 아래는 그 파일의 `gateway` 서비스와 같은 형식으로 쓴 예시이고, 서비스 이름과 포트는 Infra에서 정한다.
```yaml
  web:
    image: ghcr.io/skuad-erp/web:${WEB_VERSION:?WEB_VERSION_설정_필요}
    ports:
      - "127.0.0.1:${WEB_PORT:-18081}:8080"
    environment:
      API_UPSTREAM: http://gateway:8080
    depends_on:
      gateway:
        condition: service_healthy
    healthcheck:
      test: ["CMD", "curl", "--fail", "--silent", "--max-time", "3", "--output", "/dev/null", "http://127.0.0.1:8080/healthz"]
      interval: 10s
      timeout: 5s
      retries: 6
      start_period: 10s
    restart: unless-stopped
```
- `depends_on`: Gateway가 준비된 뒤 웹을 띄워 첫 요청부터 `/api`가 통하게 한다. 웹은 Gateway 이름을 요청 때 다시 찾으므로, Gateway만 새로 만들어도(버전 교체) 웹을 다시 시작하지 않아도 된다.
- `healthcheck`: 주소를 `localhost`가 아니라 `127.0.0.1`로 쓴다. nginx 설정이 IPv4(8080)만 열어서, 컨테이너 안에서 `localhost`가 IPv6(`::1`)로 먼저 풀리면 연결이 거절될 수 있다. `/healthz`는 웹(nginx) 자체만 확인하고, Gateway 상태는 `gateway`의 healthcheck가 본다.
- 웹을 localhost가 아닌 http 주소(예: EC2 IP)로 열면 브라우저가 Secure Refresh 쿠키를 저장하지 않아 새로고침하면 로그인이 풀린다. 그런 환경은 HTTPS로 열거나, 서버 쿠키 설정(`AUTH_REFRESH_COOKIE_SECURE`)을 Infra와 맞춘다.
