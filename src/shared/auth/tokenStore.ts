// 토큰을 읽고 쓰는 곳은 이 파일뿐. 토큰은 console과 로그에 남기지 않음
// Access는 메모리에만 둠(새로고침하면 재발급). Refresh는 서버가 httpOnly 쿠키로 다뤄 스크립트가 못 읽음(XSS 대비)

let accessToken: string | null = null

// 세션 번호. 요청 전 번호와 응답 때 번호가 다르면 그 응답을 버림(로그아웃 뒤 늦은 응답이 로그인을 되살리지 않게)
// 재발급(save)은 같은 세션이라 올리지 않음
let generation = 0

// shared/api를 import하지 않으려고 필요한 모양만 적음
type Tokens = { accessToken: string }

export const tokenStore = {
    getAccess(): string | null {
        return accessToken
    },

    save(tokens: Tokens): void {
        accessToken = tokens.accessToken
    },

    // 비밀번호 변경 성공 때 새 세션을 받음. 이전 세션 요청의 늦은 응답이 새 토큰을 덮거나 지우지 않게 번호를 올림
    replaceSession(tokens: Tokens): void {
        generation += 1
        tokenStore.save(tokens)
    },

    // authStore.endSession만 부름(사용자 정보와 함께 지워야 해서). 쿠키는 서버가 지움
    clear(): void {
        accessToken = null
        generation += 1
    },

    getGeneration(): number {
        return generation
    },

    // 예전 버전이 localStorage에 남긴 Refresh 원문을 앱 시작 때마다 지움
    removeLegacyRefresh(): void {
        try {
            localStorage.removeItem('skuad.refreshToken')
            localStorage.removeItem('skuad.refreshOwner')
        } catch {
            // 사이트 데이터를 막은 브라우저는 SecurityError. 여기서 던지면 bootstrap이 멈춰 로딩 화면에 남음
        }
    },
}
