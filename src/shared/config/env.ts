// 환경 변수를 읽는 곳은 이 파일 한 곳뿐이다.
// 다른 파일은 import.meta.env를 직접 읽지 않고 여기의 env를 가져다 쓴다.

export const env = {
    // API Gateway 주소. 비우면(기본) 화면과 같은 출처의 상대 주소(/api/...)로 부른다 — 웹 Refresh 쿠키는 화면과 Gateway가 같은
    // 사이트일 때만 실려서, 개발은 vite.config.ts의 프록시(API_PROXY_TARGET), 배포는 nginx가 /api를 Gateway로 넘긴다(웹 인증
    // 쿠키 설계 ①). 값을 넣으면 그 주소로 바로 부름 — 예: http://localhost:8080 (끝 / 와 /api 없음)
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '',

    // 개발용 가짜 서버(MSW)를 켤지 — 'true'일 때만(값이 없거나 다른 글자면 끔).
    // 개발 모드인지는 main.tsx가 import.meta.env.DEV로 따로 본다
    useMock: import.meta.env.VITE_USE_MOCK === 'true',

    // 목을 켠 채 실제 서버로 보낼 도메인, 쉼표로 구분한 목 핸들러 이름(예: 'auth,salesOrders').
    // 비었으면 전부 목. 이름이 맞는지는 목 핸들러 목록(src/mocks/handlers/index.ts)이 앱 시작 때 검사
    mockOff: (import.meta.env.VITE_MOCK_OFF ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
} as const
