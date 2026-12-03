// src/shared/api/auth.ts
import { useMutation } from '@tanstack/react-query'
import { tokenStore, useAuthStore, type AuthUser } from '@/shared/auth'
import { http } from './http'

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
