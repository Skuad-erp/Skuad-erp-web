// 토큰을 읽고 쓰는 곳은 이 파일 한 곳뿐이다.
// Access: 메모리(모듈 변수) — 새로고침하면 사라지고, 앱 시작 때 Refresh로 다시 받는다.
// Refresh: localStorage — 새로고침 · 새 탭에도 로그인을 유지한다.
//   XSS에 약하므로 dangerouslySetInnerHTML 금지, 토큰을 console · 로그에 남기지 않는다.

const REFRESH_KEY = 'skuad.refreshToken'

let accessToken: string | null = null

// 로그인 세대 번호 — 로그아웃할 때마다 1씩 올린다.
// 재발급 요청 전에 번호를 기억해 두고, 응답이 왔을 때 번호가 바뀌었으면
// (그사이 로그아웃됨) 그 응답을 버려서 로그인 상태가 되살아나지 않게 한다.
let generation = 0

// 로그인 · 재발급 · 비밀번호 변경 응답(인증 결과)에서 쓰는 토큰 두 개.
// shared/api를 import하지 않으려고 필요한 모양만 적었다 — 인증 결과 객체를 그대로 넘겨도 된다.
type Tokens = {
    accessToken: string
    refreshToken: string
}

export const tokenStore = {
    getAccess(): string | null {
        return accessToken
    },

    // 다른 탭이 재발급으로 Refresh를 바꿨을 수 있어서, 메모리에 따로 두지 않고 매번 저장소에서 읽는다.
    getRefresh(): string | null {
        return localStorage.getItem(REFRESH_KEY)
    },

    save(tokens: Tokens): void {
        accessToken = tokens.accessToken
        localStorage.setItem(REFRESH_KEY, tokens.refreshToken)
    },

    // authStore.endSession만 부른다(로그아웃 성공 · 재발급 401 · 정지 403) — 사용자 정보와 함께 지워야 해서
    clear(): void {
        accessToken = null
        localStorage.removeItem(REFRESH_KEY)
        generation += 1
    },

    getGeneration(): number {
        return generation
    },
}
