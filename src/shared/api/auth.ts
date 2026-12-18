import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query'
import { tokenStore, useAuthStore, type AuthUser } from '@/shared/auth'
import { ApiError, http, reissueTokens, WEB_AUTH } from './http'
import { userKeys } from './users'

// 칸 이름 = API 필드 이름 → 서버 details 키를 setError에 그대로 쓸 수 있음
export type LoginBody = { employeeNumber: string; password: string }
export type ChangePasswordBody = { currentPassword: string; newPassword: string; newPasswordConfirm: string }

// 웹 인증 결과. Refresh 토큰은 httpOnly 쿠키로 와서 본문에 없음(만료 시각만 있음)
export type AuthResult = {
    tokenType: string // 'Bearer'
    accessToken: string
    accessTokenExpiresAt: string // ISO 날짜, 시각
    refreshTokenExpiresAt: string
    user: AuthUser
}

// 웹 인증 주소(/api/auth/web/*). 네 요청 모두 WEB_AUTH를 붙임
export const authApi = {
    // 성공하면 서버가 Refresh 쿠키를 심음
    login: (body: LoginBody) => http.post<AuthResult>('/api/auth/web/login', body, WEB_AUTH).then((res) => res.data),
    // 지금 세션만 끝냄(같은 계정의 다른 브라우저 로그인은 그대로)
    logout: () => http.post<null>('/api/auth/web/logout', undefined, WEB_AUTH).then(() => undefined),
    // 성공하면 서버가 모든 세션을 지우고 새 인증 결과와 쿠키를 줌
    changePassword: (body: ChangePasswordBody) =>
        http.patch<AuthResult>('/api/auth/web/password', body, WEB_AUTH).then((res) => res.data),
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

// 비밀번호 변경 중인지 레이아웃이 알 수 있게 붙이는 이름
const CHANGE_PASSWORD_KEY = ['auth', 'change-password'] as const

// 비밀번호 변경. 서버가 기존 세션을 모두 지우므로 응답의 새 토큰으로 바로 바꿈(안 하면 다음 요청이 401로 로그아웃됨)
export function useChangePassword() {
    const queryClient = useQueryClient()
    const setUser = useAuthStore((s) => s.setUser)
    return useMutation({
        mutationKey: CHANGE_PASSWORD_KEY,
        mutationFn: authApi.changePassword,
        // 응답 때 읽으면 이미 바뀌었을 수 있어 보낼 때 세대를 기록
        onMutate: () => ({ generation: tokenStore.getGeneration() }),
        onSuccess: (result, _body, started) => {
            // 기다리는 사이 세션이 끝났으면 늦게 온 성공으로 로그인을 되살리지 않음
            if (started?.generation !== tokenStore.getGeneration()) return
            tokenStore.replaceSession(result) // 세대도 올려 이전 세션의 늦은 응답을 버림
            setUser(result.user)
            // 마지막 변경일을 서버 값으로 다시 받음
            void queryClient.invalidateQueries({ queryKey: userKeys.me })
        },
    })
}

// 로그아웃이 진행 중인지 AppLayout도 알 수 있게 붙이는 이름
const LOGOUT_KEY = ['auth', 'logout'] as const

// 로그아웃. 서버가 성공한 뒤에만 토큰과 사용자를 지움. 실패 안내는 부르는 화면이 정함
export function useLogout() {
    const queryClient = useQueryClient()
    const endSession = useAuthStore((s) => s.endSession)
    const mutation = useMutation({
        mutationKey: LOGOUT_KEY,
        mutationFn: authApi.logout,
        // mutate() 콜백은 부른 화면이 사라지면 안 불려서 옵션에 둠
        onSuccess: () => endSession({ reason: 'logout' }),
    })
    // 로그아웃이나 비밀번호 변경 중이면 무시. 토스트의 '다시 시도'는 옛 렌더 함수라 isPending 대신 지금 값을 봄
    const logout = (options?: Parameters<typeof mutation.mutate>[1]) => {
        if (queryClient.isMutating({ mutationKey: LOGOUT_KEY }) > 0) return
        if (queryClient.isMutating({ mutationKey: CHANGE_PASSWORD_KEY }) > 0) return
        mutation.mutate(undefined, options)
    }
    return { logout }
}

// 로그아웃 중이면 AppLayout이 화면 전체를 잠금
export function useIsLoggingOut() {
    return useIsMutating({ mutationKey: LOGOUT_KEY }) > 0
}

// 비밀번호 변경 중에도 화면 전체를 잠금. 변경 중에 로그아웃하면 바뀐 비밀번호를 모르게 됨
export function useIsChangingPassword() {
    return useIsMutating({ mutationKey: CHANGE_PASSWORD_KEY }) > 0
}

// 응답 없음, 5xx: 서버가 쿠키를 봤는지 몰라 로그인 여부를 정할 수 없음
const isUnreachable = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status >= 500)

// 앱 시작 때 Refresh 쿠키로 로그인을 되살림. main.tsx에서 부름
// (useEffect가 아닌 이유: StrictMode가 두 번 실행해 재발급이 겹치면 로그인이 풀릴 수 있음)
export async function bootstrap(): Promise<void> {
    tokenStore.removeLegacyRefresh()
    const { setBoot } = useAuthStore.getState()
    try {
        // httpOnly라 쿠키가 있는지 몰라 늘 부름
        await reissueTokens()
        setBoot('done')
    } catch (error) {
        // 응답 없음, 5xx만 다시 시도를 안내. 로그인 화면으로 보내면 쿠키가 살아 있어도 다시 로그인하게 됨
        setBoot(isUnreachable(error) ? 'failed' : 'done')
    }
}
