import { HttpResponse } from 'msw/http'

// 서버 공통 응답 형식 그대로 — { success, data, error } (User/Auth 상세 명세 '공통 요청과 응답')
export function ok<T>(data: T) {
    return HttpResponse.json({ success: true, data, error: null })
}

export function fail(status: number, code: string, message: string, details: Record<string, string> | null = null) {
    return HttpResponse.json({ success: false, data: null, error: { code, message, details } }, { status })
}
