import { HttpResponse } from 'msw/http'

// 서버 공통 응답 형식 { success, data, error }. status는 등록 201처럼 200이 아닐 때만 넘김
export function ok<T>(data: T, status = 200) {
    return HttpResponse.json({ success: true, data, error: null }, { status })
}

// details 모양은 오류마다 달라 묶지 않음(400은 필드별 메시지, 재고 부족 409는 items)
export function fail(status: number, code: string, message: string, details: Record<string, unknown> | null = null) {
    return HttpResponse.json({ success: false, data: null, error: { code, message, details } }, { status })
}

// 보호 API 공통 401(Gateway 흉내). 모르는 Access 토큰이나 끝난 세션
export const unauthorized = () => fail(401, 'AUTH_ACCESS_TOKEN_INVALID', '인증이 필요합니다. 다시 로그인해 주세요.')
