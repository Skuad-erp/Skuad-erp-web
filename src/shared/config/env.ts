// 환경 변수를 읽는 곳은 이 파일 한 곳뿐이다.
// 다른 파일은 import.meta.env를 직접 읽지 않고 여기의 env를 가져다 쓴다.

// vite-env.d.ts의 타입(string)은 약속일 뿐이라, 실제로 값이 들어왔는지 실행할 때 확인한다.
// 비어 있으면 앱 시작 때 바로 멈춰서, 엉뚱한 주소로 요청이 나가기 전에 원인을 알려 준다.
function required(name: string, value: string | undefined): string {
    if (!value) {
        throw new Error(
            `환경 변수 ${name} 값이 비어 있습니다. .env.example을 복사해 .env.local을 만들어 주세요.`,
        )
    }
    return value
}

export const env = {
    // API Gateway 주소 — 예: http://localhost:8080 (끝 / 와 /api 없음)
    apiBaseUrl: required('VITE_API_BASE_URL', import.meta.env.VITE_API_BASE_URL),

    // 개발용 가짜 서버(MSW)를 켤지 — 'true'일 때만(값이 없거나 다른 글자면 끔).
    // 개발 모드인지는 main.tsx가 import.meta.env.DEV로 따로 본다
    useMock: import.meta.env.VITE_USE_MOCK === 'true',

    // 목을 켠 채 실제 서버로 보낼 도메인, 쉼표로 구분한 목 핸들러 이름(예: 'auth,users,salesOrders').
    // 비었으면 전부 목. 이름이 맞는지는 목 핸들러 목록(src/mocks/handlers/index.ts)이 앱 시작 때 검사
    mockOff: (import.meta.env.VITE_MOCK_OFF ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
} as const
