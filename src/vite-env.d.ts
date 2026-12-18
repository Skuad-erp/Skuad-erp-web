// import.meta.env 타입

// 선언하지 않은 이름으로 읽으면 타입 오류
interface ViteTypeOptions {
    strictImportMetaEnv: unknown
}

interface ImportMetaEnv {
    readonly VITE_API_BASE_URL?: string // Gateway 주소, 비우면 같은 출처
    readonly VITE_USE_MOCK?: string // 'true'면 개발용 가짜 서버(MSW)를 켬
    readonly VITE_MOCK_OFF?: string // 목을 켠 채 실제 서버로 보낼 도메인(쉼표로 구분)
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
