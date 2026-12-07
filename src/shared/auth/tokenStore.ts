// 토큰을 읽고 쓰는 곳은 이 파일 한 곳뿐이다.
// Access: 메모리(모듈 변수) — 새로고침하면 사라지고, 앱 시작 때 Refresh로 다시 받는다.
// Refresh: localStorage — 새로고침 · 새 탭에도 로그인을 유지한다.
//   XSS에 약하므로 dangerouslySetInnerHTML 금지, 토큰을 console · 로그에 남기지 않는다.

const REFRESH_KEY = 'skuad.refreshToken'
// Refresh 주인(사번) — 저장소는 같은 브라우저의 모든 탭이 같이 쓰므로, 다른 탭에서 다른 사람이
// 로그인했는지 알려고 함께 둔다(사번은 토큰 sub에도 있는 값)
const OWNER_KEY = 'skuad.refreshOwner'

let accessToken: string | null = null

// 로그인 세대 번호 — 세션이 끝나거나(clear) 비밀번호 변경으로 새 세션으로 바뀔 때(replaceSession) 1씩 올린다.
// 재발급 · 비밀번호 변경 요청 전에 번호를 기억해 두고, 응답이 왔을 때 번호가 바뀌었으면
// (그사이 로그아웃 · 세션 교체) 그 응답을 버려서 로그인 상태가 되살아나거나 새 세션을 덮어쓰지 않게 한다.
// 재발급(save)은 올리지 않는다 — 같은 세션이라, 재발급 전에 보낸 요청의 401도 재발급 · 재시도 대상이어야 해서
let generation = 0

// 로그인 · 재발급 · 비밀번호 변경 응답(인증 결과)에서 쓰는 토큰 두 개와 주인 사번.
// shared/api를 import하지 않으려고 필요한 모양만 적었다 — 인증 결과 객체를 그대로 넘겨도 된다.
type Tokens = {
    accessToken: string
    refreshToken: string
    user: { employeeNumber: string }
}

export const tokenStore = {
    getAccess(): string | null {
        return accessToken
    },

    // 다른 탭이 재발급으로 Refresh를 바꿨을 수 있어서, 메모리에 따로 두지 않고 매번 저장소에서 읽는다.
    getRefresh(): string | null {
        return localStorage.getItem(REFRESH_KEY)
    },

    // 저장소의 Refresh가 이 사람 것인지 — 비었으면(어느 탭에서 로그아웃) · 주인이 다르면(다른 탭에서 다른 사람 로그인) false.
    // 재발급 전(http.ts)과 비밀번호 변경 성공을 저장하기 전(auth.ts)에 같은 규칙으로 봄
    heldBy(employeeNumber: string): boolean {
        return localStorage.getItem(REFRESH_KEY) !== null && localStorage.getItem(OWNER_KEY) === employeeNumber
    },

    save(tokens: Tokens): void {
        accessToken = tokens.accessToken
        localStorage.setItem(REFRESH_KEY, tokens.refreshToken)
        localStorage.setItem(OWNER_KEY, tokens.user.employeeNumber)
    },

    // 비밀번호 변경 성공 — 서버가 이전 세션을 모두 지우고 새 세션을 줌(AU-04). 세대를 올려, 이전 세션으로 보낸
    // 요청 · 재발급의 늦은 응답(성공이든 401이든)이 새 토큰을 덮어쓰거나 endSession으로 지우지 않게 한다(http.ts 세대 검사)
    replaceSession(tokens: Tokens): void {
        generation += 1
        tokenStore.save(tokens)
    },

    // authStore.endSession만 부른다(로그아웃 성공 · 재발급 401 · 정지 403) — 사용자 정보와 함께 지워야 해서.
    // owner = 이 탭의 사용자 사번(로그인 전이면 null). 이 탭의 Access · 세대 번호는 늘 지우고,
    // 공유 저장소는 주인이 다른 사람이면 둔다 — 다른 탭에서 로그인한 그 사람까지 로그아웃시키지 않게
    clear(owner: string | null): void {
        accessToken = null
        generation += 1
        const storedOwner = localStorage.getItem(OWNER_KEY)
        if (owner === null || storedOwner === null || storedOwner === owner) {
            localStorage.removeItem(REFRESH_KEY)
            localStorage.removeItem(OWNER_KEY)
        }
    },

    getGeneration(): number {
        return generation
    },
}
