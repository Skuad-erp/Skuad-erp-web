import { HttpResponse } from 'msw/http'

// 서버 공통 응답 형식 그대로 — { success, data, error } (User/Auth 상세 명세 '공통 요청과 응답')
export function ok<T>(data: T) {
    return HttpResponse.json({ success: true, data, error: null })
}

export function fail(status: number, code: string, message: string, details: Record<string, string> | null = null) {
    return HttpResponse.json({ success: false, data: null, error: { code, message, details } }, { status })
}

// 보호 API 공통 401(Gateway 흉내) — 모르는 Access · 끝난 세션. 화면은 재발급 한 번 뒤 다시 요청
export const unauthorized = () => fail(401, 'AUTH_ACCESS_TOKEN_INVALID', '인증이 필요합니다. 다시 로그인해 주세요.')
