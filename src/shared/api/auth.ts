// src/shared/api/auth.ts
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { tokenStore, useAuthStore, type AuthUser } from '@/shared/auth'
import { http, reissueTokens } from './http'
import { userKeys } from './users'

// 칸 이름 = API 필드 이름 → 서버 details 키를 setError에 그대로 쓸 수 있음
export type LoginBody = { employeeNumber: string; password: string }
export type ChangePasswordBody = { currentPassword: string; newPassword: string; newPasswordConfirm: string }

// 인증 결과 — AU-01 · 02 · 04 공통 (User/Auth 상세 명세)
export type AuthResult = {
    tokenType: string // 'Bearer'
    accessToken: string
    accessTokenExpiresAt: string // ISO 날짜 · 시각
    refreshToken: string
    refreshTokenExpiresAt: string
    user: AuthUser
}

export const authApi = {
    login: (body: LoginBody) => http.post<AuthResult>('/api/auth/login', body).then((res) => res.data),
    // AU-03 — 본문 없음, 성공 data null. 지금 세션만 지움(같은 계정의 다른 PC · 브라우저 로그인은 그대로)
    logout: () => http.post<null>('/api/auth/logout').then(() => undefined),
    // AU-04 — PENDING · ACTIVE 모두. 성공하면 서버가 이 사용자의 모든 세션을 지우고 새 인증 결과를 줌
    changePassword: (body: ChangePasswordBody) => http.patch<AuthResult>('/api/auth/password', body).then((res) => res.data),
}

export function useLogin() {
    const setUser = useAuthStore((s) => s.setUser)
    return useMutation({
        mutationFn: authApi.login,
        onSuccess: (result) => {
            tokenStore.save(result) // 먼저 토큰
            setUser(result.user) // 그다음 사용자
        },
    })
}

// 비밀번호 변경이 진행 중인지 레이아웃이 알 수 있게 붙이는 이름(로그아웃의 LOGOUT_KEY와 같은 방식)
const CHANGE_PASSWORD_KEY = ['auth', 'change-password'] as const

// AU-02 비밀번호 변경 — 서버가 기존 세션을 모두 지우므로 응답의 새 토큰으로 바로 교체(안 하면 다음 요청이 401 → 재발급 401 → 로그인 화면).
// PENDING이면 user가 ACTIVE로 바뀌어 가드가 강제 화면 밖으로 보냄. 이동 · 안내는 부르는 화면이 정함
export function useChangePassword() {
    const queryClient = useQueryClient()
    const setUser = useAuthStore((s) => s.setUser)
    return useMutation({
        mutationKey: CHANGE_PASSWORD_KEY,
        mutationFn: authApi.changePassword,
        // 보낼 때의 세대 번호 — 응답이 왔을 때 읽으면 이미 바뀌었을 수 있어 요청 시작 때 기록
        onMutate: () => ({ generation: tokenStore.getGeneration() }),
        onSuccess: (result, _body, started) => {
            // 기다리는 사이 이 탭의 세션이 끝났음(강제 모드 로그아웃 링크 · 만료 등) — 늦게 온 성공으로 로그인을
            // 되살리거나 그 뒤 로그인한 사람을 덮어쓰지 않음(재발급 응답과 같은 기준, PR #11 리뷰)
            if (started?.generation !== tokenStore.getGeneration()) return
            // 기다리는 사이 다른 탭에서 로그아웃했거나(저장소 비어 있음) 다른 사람이 로그인함(주인 다름) — 이 탭의 세대 번호는
            // 그대로라 위에서 못 거름. 저장하면 그 사람의 로그인을 덮어써 새 탭이 이 사람으로 열림 → 재발급과 같은 규칙으로
            // 응답을 버리고 이 탭도 함께 로그아웃(문구 없음, 다른 사람의 Refresh는 endSession이 남김 — PR #11 리뷰 3차)
            const { user, endSession } = useAuthStore.getState()
            if (!user || !tokenStore.heldBy(user.employeeNumber)) {
                if (user) endSession({ reason: 'logout' })
                return
            }
            tokenStore.replaceSession(result) // 로그인과 같은 순서 — 먼저 토큰. 세대도 올려 이전 세션의 늦은 응답을 버림
            setUser(result.user)
            // MY-01 '마지막 변경'이 새 날짜로 — 낙관적으로 고치지 않고 서버 값으로 다시 받음
            void queryClient.invalidateQueries({ queryKey: userKeys.me })
        },
    })
}

// 로그아웃이 진행 중인지 AppLayout도 알 수 있게 붙이는 이름
const LOGOUT_KEY = ['auth', 'logout'] as const

// AU-03 로그아웃 — 서버가 성공한 뒤에만 토큰 · 사용자를 지움 → RequireAuth가 /login으로(안내 · 원래 주소 없음).
// Access가 만료됐으면 http 인터셉터가 재발급 한 번 뒤 다시 보냄. 실패 안내(토스트)는 부르는 화면이 정함
export function useLogout() {
    const queryClient = useQueryClient()
    const endSession = useAuthStore((s) => s.endSession)
    const mutation = useMutation({
        mutationKey: LOGOUT_KEY,
        mutationFn: authApi.logout,
        // useMutation 옵션에 둠 — mutate()에 넘긴 콜백은 부른 화면이 사라지면 실행되지 않아서
        onSuccess: () => endSession({ reason: 'logout' }),
    })
    // 요청 중이면 무시(AU-03 중복 요청). 렌더 때 값(isPending)이 아니라 부르는 순간의 값을 봄 — 실패 토스트의
    // '다시 시도'는 옛 렌더에서 만든 함수라 isPending이 옛 값이고, 토스트는 AppLayout inert 밖이라 눌림
    // 비밀번호 변경 중에도 무시 — 화면은 inert로 잠기지만 토스트(잠금 밖)의 '다시 시도'는 눌림. 변경 중에 로그아웃되면
    // 서버에서는 바뀐 비밀번호를 화면이 버리게 됨(PR #11 리뷰 2차)
    const logout = (options?: Parameters<typeof mutation.mutate>[1]) => {
        if (queryClient.isMutating({ mutationKey: LOGOUT_KEY }) > 0) return
        if (queryClient.isMutating({ mutationKey: CHANGE_PASSWORD_KEY }) > 0) return
        mutation.mutate(undefined, options)
    }
    return { logout }
}

// 로그아웃 요청 중인지 — AppLayout이 그동안 화면 전체를 잠금(AU-03 '중복 클릭과 새 업무 요청을 막고')
export function useIsLoggingOut() {
    return useIsMutating({ mutationKey: LOGOUT_KEY }) > 0
}

// 비밀번호 변경 요청 중인지 — 로그아웃과 같이 화면 전체를 잠금. 변경 중에 로그아웃 링크 · 계정 블록 로그아웃이 눌리면
// 서버는 비밀번호를 바꿨는데 화면은 응답을 버려(세대 번호) 사용자가 바뀐 줄 모름(PR #11 리뷰 2차)
export function useIsChangingPassword() {
    return useIsMutating({ mutationKey: CHANGE_PASSWORD_KEY }) > 0
}

// 앱 시작 재발급 — 저장된 Refresh로 로그인을 되살린다(설계 4장 1번).
// main.tsx가 한 번 부름(useEffect 아님 — 개발 모드 StrictMode가 두 번 실행하면 재발급이 두 번 나감.
// Web Locks가 없는 http://IP 접속이면 같은 Refresh로 겹쳐 두 번째가 401 → 방금 로그인이 풀림)
export async function bootstrap(): Promise<void> {
    try {
        // 저장된 로그인이 없으면 요청 없이 끝냄 → RequireAuth가 /login으로
        if (tokenStore.getRefresh()) await reissueTokens()
    } catch {
        // 실패 처리는 reissueTokens가 이미 함 — 401 만료 · 403 정지는 endSession, 응답 없음 · 5xx는 Refresh를 지우지 않음(로그아웃 아님)
    } finally {
        useAuthStore.getState().finishBoot() // 성공이든 실패든 로딩을 끝내고 라우터를 그림
    }
}
