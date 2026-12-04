// src/shared/api/auth.ts
import { useMutation } from '@tanstack/react-query'
import { tokenStore, useAuthStore, type AuthUser } from '@/shared/auth'
import { http, reissueTokens } from './http'

// 칸 이름 = API 필드 이름 → 서버 details 키를 setError에 그대로 쓸 수 있음
export type LoginBody = { employeeNumber: string; password: string }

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
