// 토큰을 읽고 쓰는 곳은 이 파일 한 곳뿐이다.
// Access: 메모리(모듈 변수) — 새로고침하면 사라지고, 앱 시작 때 재발급(AU-06)으로 다시 받는다.
// Refresh: 화면이 갖지 않는다. 서버가 httpOnly 쿠키로 주고받아 자바스크립트가 읽을 수 없고(웹 인증 공통 기준),
//   브라우저가 웹 인증 요청(/api/auth/web/*)에만 붙인다. 지우는 것도 서버이고 로그아웃 성공 때뿐이다
//   (재발급 401, 403 같은 실패 응답은 쿠키를 바꾸지 않음, 12/14 명세).
// Access도 XSS에 약하므로 dangerouslySetInnerHTML 금지, 토큰을 console과 로그에 남기지 않는다.

let accessToken: string | null = null

// 로그인 세대 번호 — 세션이 끝나거나(clear) 비밀번호 변경으로 새 세션으로 바뀔 때(replaceSession) 1씩 올린다.
// 재발급, 비밀번호 변경 요청 전에 번호를 기억해 두고, 응답이 왔을 때 번호가 바뀌었으면
// (그사이 로그아웃, 세션 교체) 그 응답을 버려서 로그인 상태가 되살아나거나 새 세션을 덮어쓰지 않게 한다.
// 재발급(save)은 올리지 않는다 — 같은 세션이라, 재발급 전에 보낸 요청의 401도 재발급과 재시도 대상이어야 해서
let generation = 0

// 로그인, 재발급, 비밀번호 변경 응답(웹 인증 결과)에서 쓰는 Access 토큰.
// shared/api를 import하지 않으려고 필요한 모양만 적었다 — 인증 결과 객체를 그대로 넘겨도 된다
type Tokens = { accessToken: string }

export const tokenStore = {
    getAccess(): string | null {
        return accessToken
    },

    save(tokens: Tokens): void {
        accessToken = tokens.accessToken
    },

    // 비밀번호 변경 성공 — 서버가 이전 세션을 모두 지우고 새 세션을 줌(AU-08). 세대를 올려, 이전 세션으로 보낸
    // 요청과 재발급의 늦은 응답(성공이든 401이든)이 새 토큰을 덮어쓰거나 endSession으로 지우지 않게 한다(http.ts 세대 검사)
    replaceSession(tokens: Tokens): void {
        generation += 1
        tokenStore.save(tokens)
    },

    // authStore.endSession만 부른다(로그아웃 성공, 재발급 401, 정지 403, 다른 사람의 쿠키) — 사용자 정보와 함께 지워야 해서.
    // 이 탭의 Access와 세대 번호만. 쿠키는 httpOnly라 화면이 지울 수 없음(로그아웃 성공 때 서버가 지움)
    clear(): void {
        accessToken = null
        generation += 1
    },

    getGeneration(): number {
        return generation
    },

    // 쿠키로 바꾸기 전 버전이 localStorage에 남긴 Refresh 원문과 주인 사번(웹 인증 쿠키 설계 ③). 더는 읽지 않지만 원문이
    // 저장소에 남지 않게 앱 시작(bootstrap) 때마다 지움 — 없으면 아무 일도 없음. 배포 전이라 남아 있는 곳은 개발 브라우저뿐
    removeLegacyRefresh(): void {
        try {
            localStorage.removeItem('skuad.refreshToken')
            localStorage.removeItem('skuad.refreshOwner')
        } catch {
            // 사이트 데이터를 막은 브라우저는 localStorage에 손대기만 해도 SecurityError. 막혔으면 남은 값도 없으니 넘어감 —
            // 여기서 던지면 bootstrap이 boot를 정하기 전에 끝나 로딩 화면에 멈춤(PR #78 리뷰)
        }
    },
}
