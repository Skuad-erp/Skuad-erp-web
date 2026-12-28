# SKUad ERP 웹

현대 파츠 통합 부품 ERP의 웹 화면이다. 본사와 지점이 한 사이트를 쓰고, 권한(5종)과 소속(본사, 지점)에 따라 메뉴, 주소, 데이터 범위가 나뉜다.
백엔드 서비스 5개(User/Auth, Item, Inventory, Procurement, Sales)는 API Gateway 하나로 부른다.

- 배포 주소: https://skuaderp.com
- 발표자료: [SKUad 발표자료(PDF)](https://drive.google.com/file/d/1UoVCRT8L775-U6lB37LtJz9clITXlYXy/view?usp=sharing)
- 시연 영상: [SKUad 시연 영상](https://drive.google.com/file/d/1wD38DtXKJs9qPh0jhAYIsNVlKfP8wI3U/view?usp=sharing)
- 관련 레포: [Infra(Gateway, Compose)](https://github.com/Skuad-erp/Skuad-erp-B-Infra), [모바일](https://github.com/Skuad-erp/Skuad-erp-mobile),
  백엔드 [User/Auth](https://github.com/Skuad-erp/Skuad-erp-B-User-auth), [Item](https://github.com/Skuad-erp/Skuad-erp-B-Item),
  [Inventory](https://github.com/Skuad-erp/Skuad-erp-B-Inventory), [Procurement](https://github.com/Skuad-erp/Skuad-erp-B-Procurement),
  [Sales](https://github.com/Skuad-erp/Skuad-erp-B-Sales)

## 화면

본사는 ADMIN, HQ_MANAGER, HQ_STAFF이고 지점은 BRANCH_MANAGER, BRANCH_STAFF이다. 지점은 자기 지점 데이터만 보고, 범위는 서버가 자른다.
로그인하면 ADMIN은 `/users`, HQ_MANAGER와 HQ_STAFF는 `/dashboard`, 지점은 `/inventory`로 간다.
비밀번호를 바꿔야 하는 계정(PENDING)은 `/password/change` 밖으로 나갈 수 없다.

| 화면 | 주소 | 권한 |
| --- | --- | --- |
| 로그인 | `/login` | 로그인 전 |
| 비밀번호 변경 | `/password/change`(첫 로그인), `/me/password` | 본인 |
| 마이페이지 | `/me` | 전원 |
| 대시보드 | `/dashboard` | 본사 |
| 재고 조회와 조정 | `/inventory` (조정은 모달) | 전원, 조정은 ADMIN과 HQ_MANAGER |
| 재고 이력 | `/inventory/history` | 전원 |
| 구매 주문 목록 | `/purchase-orders` | 본사 |
| 구매 주문 등록, 수정 | `/purchase-orders/new`, `/purchase-orders/:poNumber/edit` | 본사 |
| 구매 주문 상세 | `/purchase-orders/:poNumber` (입고는 모달) | 본사 |
| (본사), (지점) 발주 요청 목록 | `/sales-orders` | 전원 |
| 발주 요청 상세 | `/sales-orders/:soNumber` | 전원 |
| 출고 처리 | `/sales-orders/:soNumber/ship` | 본사 |
| 발주 요청 등록 | `/sales-orders/new` | 지점 |
| 도착 확인 | `/sales-orders/:soNumber/arrive` | 지점 |
| 부품 | `/items` (추가, 수정은 모달) | 전원, 변경은 본사 |
| 창고 | `/warehouses` | 본사, 변경은 ADMIN과 HQ_MANAGER |
| 공급사 | `/vendors` | ADMIN, HQ_MANAGER |
| 사용자 | `/users` (추가, 수정은 모달, 상세는 오른쪽 패널) | ADMIN |
| 오류 | 권한 밖 주소는 403 화면, 없는 주소는 404 화면 | |

발표 KPI는 아래 화면에서 보인다.

| KPI | 화면 |
| --- | --- |
| 지점 발주 처리 4시간 이내 | SO-02 상세의 처리 시간(요청부터 출고 처리까지)과 목표 안 여부 |
| 시스템과 실재고 일치율 95% 이상 | IV-01 위 실사 일치율 상자(ADMIN, HQ_MANAGER에게만 보임) |
| 임의 부품 6개월 이동 이력 즉시 조회 | IV-03 빠른 기간 '6개월' |

## 기술 스택

| 분야 | 쓰는 것 | 고른 이유 |
| --- | --- | --- |
| 화면 | React 19, TypeScript 6 | |
| 빌드 | Vite 8 | 개발 서버 프록시로 `/api`를 Gateway에 붙인다 |
| 라우팅 | React Router 8 (Data Mode) | 주소별 권한 가드, 화면별 lazy, 라우트 오류 화면 |
| 서버 데이터 | TanStack Query 5 | 캐시, 다시 받기, 처리 뒤 관련 목록 무효화 |
| 로그인 정보 | Zustand 5 | axios 인터셉터(React 밖)가 재발급 실패 때 로그인 정보를 바로 지워야 해서 |
| API 호출 | axios 1 | 인스턴스 하나에서 응답 풀기, 오류 형식 통일, 401 재발급 |
| 폼 | React Hook Form 7, Zod 4 | 폼 칸 이름을 API 필드 이름과 같게 둬서 서버 검증 오류를 그 칸에 바로 보인다 |
| 스타일 | Tailwind CSS 4 | 색과 글자는 디자인 토큰(`src/app/styles/index.css`의 `@theme`)만 쓴다 |
| 목 서버 | MSW 3 | 백엔드가 뜨기 전에 화면과 흐름을 먼저 만들었다. 개발 모드에서만 켜진다 |

## 폴더 구조

FSD(Feature-Sliced Design)의 최소 형태로 app, pages, shared 세 층만 둔다. 두 화면 이상이 같은 블록을 쓰는 게 확인될 때만 층을 더 나눈다.

```
src/
├─ main.tsx      진입점(목 서버 켜기, 앱 시작 재발급)
├─ app/          라우터, 권한 가드, 레이아웃과 사이드바, QueryClient, 디자인 토큰
├─ pages/        화면. 도메인마다 한 폴더에 목록, 상세, 등록, 모달을 같이 둔다
│  └─ <화면>/    ui/(컴포넌트), model/(화면 로직), index.ts(라우터에 공개할 페이지)
├─ shared/
│  ├─ api/       axios 인스턴스, 도메인별 요청 함수와 쿼리 키와 훅과 타입, 앱 시작 재발급
│  ├─ auth/      로그인 정보 스토어(Zustand), 토큰 보관
│  ├─ ui/        공통 컴포넌트(표, 페이지 넘김, 숫자 상자, 모달, 토스트 등)
│  ├─ lib/       권한, 목록 조건(URL), 날짜와 숫자 형식, 검증 스키마
│  └─ config/    환경 변수
└─ mocks/        MSW 목 서버(개발 전용, 운영 번들에 안 들어감)
```

- import는 `app` → `pages` → `shared` 한 방향만 한다. 화면끼리는 import하지 않고 주소로 이동한다.
- 폴더 밖에서는 `@/pages/users`, `@/shared/ui`처럼 각 폴더의 `index.ts`로만 가져온다.
- 화면은 axios를 직접 부르지 않고 `shared/api`의 함수와 훅만 쓴다.

## 설계에서 정한 것

- **화면과 API를 같은 주소로**: Refresh 토큰은 httpOnly 쿠키(SameSite=Strict, Secure, Path `/api/auth/web`)라서 화면과 Gateway가 같은 사이트일 때만 실린다.
  그래서 개발(Vite 프록시), 로컬 Compose(nginx), 운영(EC2) 모두 화면과 같은 주소의 `/api`로 부르고, 서버 쪽에서 Gateway로 넘긴다. Access 토큰은 메모리에만 둔다.
- **401이면 재발급 한 번**: 여러 요청이 동시에 401을 받아도 재발급은 한 번만 하고(탭 사이도 `navigator.locks`로 한 번), 원래 요청을 다시 보낸다.
  재발급도 401이면 로그인 화면으로 간다. 앱을 열 때 재발급 응답이 없으면 로그인 여부를 모르니 로그아웃시키지 않고 '다시 시도' 화면을 보인다.
- **서버 데이터와 로그인 정보를 나눈다**: 서버 데이터는 TanStack Query에만 두고 스토어에 복사하지 않는다.
  조회는 30초 캐시, 실패하면 한 번 더(4xx는 안 함). 처리 요청(승인, 출고, 입고 등)은 다시 보내지 않는다.
- **목록 조건은 주소에**: 검색, 필터, 정렬, 페이지를 URL 쿼리에 두고 그대로 API 파라미터로 보낸다. 거르고 정렬하는 건 서버가 한다.
  새로고침하거나 뒤로 가거나 링크를 나눠도 같은 목록이 보인다.
- **서버가 확정한 뒤에만 바꾼다**: 재고와 주문 상태는 낙관적 업데이트를 하지 않는다. 처리 요청이 실패하면 서버 메시지를 토스트로 보이고 상세를 다시 받는다.
  응답이 없거나 503이면 결과를 모르니 버튼을 잠그고 결과를 다시 확인한다. 버튼은 다시 받은 상태와 권한으로만 그린다.
- **화면 상태는 네 가지**: 로딩, 내용, 빈 상태, 오류. 빈 상태는 '정상 0건'과 '검색 결과 없음'을 나누고, 조회 실패를 0건으로 보이지 않는다(숫자는 "—").

## 실행

Node는 22.22 이상인 22 계열이나 24 이상을 쓴다(react-router 8.5가 22.22 이상을 요구하고, ESLint 10이 23을 지원하지 않음).

```bash
npm ci
cp .env.example .env.local   # PowerShell: Copy-Item .env.example .env.local
npm run dev                  # http://localhost:5173
```

`.env.example` 그대로면 목 서버로 뜬다(백엔드 없이 화면과 흐름을 볼 수 있음). 목 계정 사번은 `src/mocks/seed/users.csv`, 비밀번호는 `src/mocks/db.ts`에 있다.

실제 서버에 붙일 때는 [Infra](https://github.com/Skuad-erp/Skuad-erp-B-Infra) README대로 Compose를 띄우고 `.env.local`을 이렇게 바꾼다.

```bash
VITE_USE_MOCK=false
API_PROXY_TARGET=http://127.0.0.1:18080   # 로컬 Compose의 Gateway
```

| 명령 | 설명 |
| --- | --- |
| `npm run dev` | 개발 서버 |
| `npm run build` | 타입 검사(`tsc -b`)와 빌드 |
| `npm run lint` | 린트 |
| `npm run preview` | 빌드 결과 미리 보기 |

### 환경 변수

| 이름 | 쓰는 곳 | 기본값 | 설명 |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | 빌드 | 빈 값 | 비우면 같은 주소의 `/api`로 부른다. 번들에 문자열로 박히므로 비밀 값 금지. 보통 바꾸지 않는다 |
| `API_PROXY_TARGET` | 개발 서버 | 빈 값 | `npm run dev`가 `/api`를 넘길 Gateway 주소. `VITE_`가 아니라 번들에 안 들어간다 |
| `VITE_USE_MOCK` | 개발 서버 | `true`(`.env.example`) | 목 서버 켜기. 운영 빌드에서는 무시한다 |
| `VITE_MOCK_OFF` | 개발 서버 | 빈 값 | 목을 켠 채 실제 서버로 보낼 도메인(쉼표로 구분, 예: `auth,salesOrders`) |
| `API_UPSTREAM` | Docker 실행 | `http://gateway:8080` | nginx가 `/api`를 넘길 Gateway 주소. 끝에 `/`를 붙이지 않는다 |

`.env.local`은 git에 올라가지 않는다(`.gitignore`의 `*.local`). `.env`로 시작하는 파일은 Docker 이미지 빌드에도 들어가지 않는다(`.dockerignore`).

## 배포

### 운영(EC2)

- 주소: https://skuaderp.com (`www.skuaderp.com`은 `skuaderp.com`으로 리다이렉트)
- `skuaderp.com`과 Gateway `api.skuaderp.com`은 둘 다 EC2 서버를 가리킨다. 서버와 도메인 DNS는 인프라 담당이 관리한다.
- main에 머지하면 CI가 이미지를 만들어 EC2의 웹 컨테이너를 바꾼다. 따로 할 일은 없고, 결과는 Actions의 'EC2 Web 배포' 작업에서 본다.
  새 컨테이너가 상태 확인(`/healthz`)을 통과하지 못하면 이전 이미지로 되돌린다.
- HTTPS는 Caddy가 맡는다. 화면은 웹 컨테이너의 nginx가 주고, `/api`는 같은 주소에서 Gateway로 넘어간다.
- 새로고침이나 주소 직접 입력 때 `index.html`을 주는 것, 화면의 보안 헤더, `/assets/` 1년 캐시는 `nginx/default.conf.template`에서 정한다.
- Gateway가 응답하지 않으면 로그인이 안 된다(첫 화면이 '로그인 상태를 확인하지 못했습니다').

### Docker 이미지

nginx 이미지 하나로 빌드한 화면(dist)을 내주고, `/api` 요청은 `API_UPSTREAM`으로 넘긴다. Infra Compose에는 이미 `web` 서비스로 들어가 있다(`http://localhost:18000`).

```bash
docker build -t skuad-web:local .
# 로컬 Compose Gateway(127.0.0.1:18080)에 붙일 때. host.docker.internal은 Docker Desktop에서 내 PC를 가리킨다
docker run --rm -p 127.0.0.1:18090:8080 -e API_UPSTREAM=http://host.docker.internal:18080 skuad-web:local
```

- 화면은 http://localhost:18090, 상태 확인은 http://localhost:18090/healthz (`ok`)
- nginx는 `API_UPSTREAM`의 호스트 이름을 요청 때 DNS로 찾는다. 못 찾으면 `/api` 요청이 502이고 로그에 `could not be resolved`가 남는다.
  `/etc/hosts`에만 있는 이름(`--add-host`, `extra_hosts`)은 못 찾으니 DNS 이름이나 IP를 쓴다.
- localhost가 아닌 http 주소로 열면 브라우저가 Secure 쿠키를 저장하지 않아 새로고침하면 로그인이 풀린다. 그런 곳은 HTTPS로 연다.

### CI

- main으로 가는 PR: 린트, 타입 검사와 빌드, Docker 이미지 빌드 확인(GHCR에 올리지 않음)
- main에 머지: 린트와 빌드를 다시 확인하고 `ghcr.io/skuad-erp/web:<커밋 SHA>`를 발행한 뒤 EC2에 배포한다. 머지가 이어지면 최신 main 커밋만 배포한다
- 로컬 Compose에서 특정 버전을 쓰려면 Infra의 `.env.images`에 `WEB_VERSION=<그 SHA>`로 넣는다

## 컨벤션

- 브랜치: `feat/`, `fix/`, `chore/`, `docs/` 뒤에 짧은 영어 이름(예: `feat/sales-order-ship`). main에서 따고 PR로만 머지한다.
- 커밋: `feat: 발주 상세에 처리 시간 표시`처럼 종류와 한국어 요약. 이유가 필요하면 본문에 적는다.
- PR: 본문에 바꾼 것, 왜, 확인한 것을 적는다. CI가 통과한 뒤 머지한다.
- 화면 문구, 주석, 커밋 메시지는 한국어로 쓴다.
