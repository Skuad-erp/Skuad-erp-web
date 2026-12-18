// 환경 변수를 읽는 곳은 이 파일뿐

export const env = {
    // 비우면 같은 출처의 /api로 부름(Refresh 쿠키는 같은 사이트일 때만 실려서). 개발은 vite 프록시, 배포는 nginx가 넘김
    // 값을 넣으면 그 주소로 바로 부름(예: http://localhost:8080, 끝 / 없이)
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? '',

    // 개발용 가짜 서버(MSW)는 'true'일 때만 켬
    useMock: import.meta.env.VITE_USE_MOCK === 'true',

    // 목을 켠 채 실제 서버로 보낼 목 핸들러 이름(쉼표 구분). 비었으면 전부 목
    mockOff: (import.meta.env.VITE_MOCK_OFF ?? '')
        .split(',')
        .map((name) => name.trim())
        .filter((name) => name !== ''),
} as const
