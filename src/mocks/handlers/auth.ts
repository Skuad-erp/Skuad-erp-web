import { http } from 'msw/http'
import { env } from '@/shared/config'
import { currentUser, db, refreshCookie, seoulNow, sessions, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 웹 인증 주소만 흉내 냄(앱 주소는 웹이 부르지 않음)
const AUTH = `${env.apiBaseUrl}/api/auth/web`

const SESSION_MS = 12 * 60 * 60_000 // 세션 12시간, 재발급해도 늘지 않음

const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// 웹 인증 API 공통: X-Client: web이 없으면 400. 문구는 명세에 없어 목이 정함
const missingClient = (request: Request) =>
    request.headers.get('X-Client') === 'web' ? null : fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')

// 토큰은 진짜 JWT가 아니라 목만 아는 문자열. Refresh는 본문 대신 쿠키 통에 넣음(이전 Refresh는 덮여 무효)
function issueTokens(user: MockUser, sid: string, sessionExpiresAt: number) {
    const accessToken = `mock-access-${crypto.randomUUID()}`
    const refreshToken = `mock-refresh-${crypto.randomUUID()}`
    sessions.save(sid, { employeeNumber: user.employeeNumber, refreshToken, expiresAt: sessionExpiresAt })
    sessions.bindAccess(accessToken, sid)
    refreshCookie.set(refreshToken)
    return {
        tokenType: 'Bearer',
        accessToken,
        accessTokenExpiresAt: new Date(Date.now() + 30 * 60_000).toISOString(), // 30분
        refreshTokenExpiresAt: new Date(sessionExpiresAt).toISOString(),
        // 비밀번호는 응답에 넣지 않는다
        user: {
            employeeNumber: user.employeeNumber,
            name: user.name,
            role: user.role,
            tenancyType: user.tenancyType,
            tenancyCode: user.tenancyCode,
            status: user.status,
            passwordChangeRequired: user.passwordChangeRequired,
            position: user.position,
        },
    }
}

export const authHandlers = [
    // 웹 로그인. 검사 순서: 400 → 사번, 비밀번호 401 → 정지 403(비밀번호가 맞은 뒤에만)
    http.post(`${AUTH}/login`, async ({ request }) => {
        const badClient = missingClient(request)
        if (badClient) return badClient
        const body = (await request.json()) as { employeeNumber?: string; password?: string }
        const employeeNumber = body.employeeNumber?.trim() ?? ''
        const password = body.password ?? ''

        // 서버 검사 중 명세에 문구가 있는 72바이트만 흉내
        if (utf8Bytes(password) > 72) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', {
                password: '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.',
            })
        }

        const user = db.users.find((u) => u.employeeNumber === employeeNumber)
        if (!user || user.password !== password) {
            return fail(401, 'AUTH_LOGIN_FAILED', '사번 또는 비밀번호가 일치하지 않습니다.')
        }
        if (user.status === 'SUSPENDED') {
            return fail(403, 'AUTH_ACCOUNT_SUSPENDED', '비활성 계정입니다. 관리자에게 문의해 주세요.')
        }
        user.lastLoginAt = seoulNow() // 로그인 성공 때만, 재발급은 바꾸지 않음
        // 로그인마다 새 세션. 다른 기기 세션은 그대로
        return ok(issueTokens(user, crypto.randomUUID(), Date.now() + SESSION_MS))
    }),

    // 웹 재발급. Access와 본문 없이 쿠키만 봄
    http.post(`${AUTH}/refresh`, ({ request }) => {
        const badClient = missingClient(request)
        if (badClient) return badClient
        const cookie = refreshCookie.get()
        const session = cookie ? sessions.findByRefresh(cookie) : null
        const user = db.users.find((u) => u.employeeNumber === session?.employeeNumber)
        // 쿠키 없음, 모르는 토큰, 교체된 토큰, 끝난 세션을 구분하지 않고 401 하나
        // 실패 응답은 쿠키를 그대로 둠: 동시 재발급에서 늦게 온 실패가 다른 탭이 받은 새 쿠키를 지우지 않게
        if (!session || !user || session.expiresAt <= Date.now()) {
            return fail(401, 'AUTH_REFRESH_TOKEN_INVALID', '로그인이 만료되었습니다. 다시 로그인해 주세요.')
        }
        if (user.status === 'SUSPENDED') {
            return fail(403, 'AUTH_ACCOUNT_SUSPENDED', '비활성 계정입니다. 관리자에게 문의해 주세요.')
        }
        // 같은 sid, 같은 만료 시각에 토큰만 바꿈(쿠키도 새 값으로)
        return ok(issueTokens(user, session.sid, session.expiresAt))
    }),

    // 웹 비밀번호 변경(PENDING, ACTIVE). 검사 순서: 입력 → 현재 비밀번호 → 현재와 같음
    // 화면이 먼저 막는 길이, 형식 검사는 흉내 내지 않고 확인 불일치만 봄
    http.patch(`${AUTH}/password`, async ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        const badClient = missingClient(request)
        if (badClient) return badClient
        const body = (await request.json()) as { currentPassword?: string; newPassword?: string; newPasswordConfirm?: string }
        if (body.newPassword !== body.newPasswordConfirm) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { newPasswordConfirm: '비밀번호가 일치하지 않습니다' })
        }
        if (body.currentPassword !== user.password) {
            return fail(400, 'AUTH_CURRENT_PASSWORD_MISMATCH', '현재 비밀번호가 일치하지 않습니다.')
        }
        if (body.newPassword === user.password) {
            return fail(400, 'AUTH_PASSWORD_SAME_AS_CURRENT', '현재 비밀번호와 다른 비밀번호를 입력해 주세요.')
        }
        // 메모리라 새로고침하면 처음 비밀번호로 돌아감(개발 한계)
        user.password = body.newPassword ?? ''
        user.status = 'ACTIVE' // PENDING이었으면 강제 변경 의무 해제
        user.passwordChangeRequired = false
        user.passwordChangedAt = seoulNow().slice(0, 10)
        // 기존 세션을 모두 지우고 새 세션, 새 쿠키
        sessions.removeAllOf(user.employeeNumber)
        return ok(issueTokens(user, crypto.randomUUID(), Date.now() + SESSION_MS))
    }),

    // 웹 로그아웃. PENDING도 가능, 이 세션만 지우고 쿠키도 지움
    http.post(`${AUTH}/logout`, ({ request }) => {
        const accessToken = request.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
        const sid = sessions.sidOfAccess(accessToken)
        // Gateway 흉내라 X-Client 검사보다 먼저 Access를 봄
        if (!sid) return unauthorized()
        const badClient = missingClient(request)
        if (badClient) return badClient
        sessions.remove(sid)
        refreshCookie.clear()
        return ok(null)
    }),
]
