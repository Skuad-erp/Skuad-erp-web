// import.meta.env 타입 — Vite 기본 타입(vite/client)은 tsconfig.app.json의 types에서 이미 불러옴

// 선언하지 않은 이름(오타 등)으로 import.meta.env를 읽으면 타입 오류로 만든다
interface ViteTypeOptions {
    strictImportMetaEnv: unknown
}

interface ImportMetaEnv {
    readonly VITE_API_BASE_URL?: string // Gateway 주소, 비우면 같은 출처(상대 주소) — 없어도 됨
    readonly VITE_USE_MOCK?: string // 'true'면 개발용 가짜 서버(MSW)를 켬 — 없어도 됨
    readonly VITE_MOCK_OFF?: string // 목을 켠 채 실제 서버로 보낼 도메인(쉼표로 구분), 없어도 됨
}

interface ImportMeta {
    readonly env: ImportMetaEnv
}
