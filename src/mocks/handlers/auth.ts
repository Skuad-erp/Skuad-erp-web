import { http } from 'msw/http'
import { env } from '@/shared/config'
import { db, type MockUser } from '../db'
import { fail, ok } from '../respond'

// axios가 baseURL(Gateway)을 붙여 보내므로 같은 절대 주소로 맞춘다(상대 경로면 5173으로 해석됨)
const AUTH = `${env.apiBaseUrl}/api/auth`

const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// 인증 결과(AU-01 · 02 · 04 공통 data). 토큰은 진짜 JWT가 아니라 목 서버만 아는 문자열
function authResult(user: MockUser) {
    const now = Date.now()
    return {
        tokenType: 'Bearer',
        accessToken: `mock-access-${crypto.randomUUID()}`,
        accessTokenExpiresAt: new Date(now + 30 * 60_000).toISOString(), // 30분
        refreshToken: `mock-refresh-${crypto.randomUUID()}`,
        refreshTokenExpiresAt: new Date(now + 12 * 60 * 60_000).toISOString(), // 12시간
        // 비밀번호는 응답에 넣지 않는다
        user: {
            employeeNumber: user.employeeNumber,
            name: user.name,
            role: user.role,
            tenancyType: user.tenancyType,
            tenancyCode: user.tenancyCode,
            status: user.status,
            passwordChangeRequired: user.passwordChangeRequired,
        },
    }
}

export const authHandlers = [
    // AU-01 로그인 — 명세 순서: 검증(400) → 사번 · 비밀번호(401) → 정지(403, 비밀번호가 맞은 뒤에만)
    http.post(`${AUTH}/login`, async ({ request }) => {
        const body = (await request.json()) as { employeeNumber?: string; password?: string }
        const employeeNumber = body.employeeNumber?.trim() ?? ''
        const password = body.password ?? ''

        // 화면이 먼저 막지만 서버도 같은 한도를 본다 — 명세에 문구가 있는 72바이트만 흉내
        if (utf8Bytes(password) > 72) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', {
                password: '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.',
            })
        }

        const user = db.users.find((u) => u.employeeNumber === employeeNumber)
        if (!user || user.password !== password) {
            return fail(401, 'AUTH_LOGIN_FAILED', '사번 또는 비밀번호가 일치하지 않습니다')
        }
        if (user.status === 'SUSPENDED') {
            return fail(403, 'AUTH_ACCOUNT_SUSPENDED', '비활성 계정입니다. 관리자에게 문의')
        }
        return ok(authResult(user))
    }),
]
