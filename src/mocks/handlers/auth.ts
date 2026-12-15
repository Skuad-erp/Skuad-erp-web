import { http } from 'msw/http'
import { env } from '@/shared/config'
import { currentUser, db, refreshCookie, seoulNow, sessions, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

// axios와 같은 앞부분(env.apiBaseUrl)을 붙인다 — 비었으면 /api/...(화면과 같은 출처), 값이 있으면 그 절대 주소.
// 웹 인증 주소(AU-05~08)만 — 앱 주소(/api/auth/app/*)는 웹이 부르지 않아 만들지 않음
const AUTH = `${env.apiBaseUrl}/api/auth/web`

const SESSION_MS = 12 * 60 * 60_000 // 세션 12시간 — 로그인 때 정하고 재발급해도 늘지 않음(AU-06)

const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// 웹 인증 네 API 공통 — X-Client: web이 없으면 400(웹 인증 공통 기준). 문구는 명세에 없어 목이 정함
const missingClient = (request: Request) =>
    request.headers.get('X-Client') === 'web' ? null : fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')

// 웹 인증 결과(AU-05, 06, 08 공통 data). 토큰은 진짜 JWT가 아니라 목 서버만 아는 문자열.
// 새 Access, Refresh를 세션(sid)에 묶고 Refresh는 본문 대신 쿠키 통에 넣는다(Set-Cookie 흉내) — 이전 Refresh는 여기서 덮여 바로 무효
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
        },
    }
}

export const authHandlers = [
    // AU-05 웹 로그인 — 명세 순서: 검증(400) → 사번, 비밀번호(401) → 정지(403, 비밀번호가 맞은 뒤에만)
    http.post(`${AUTH}/login`, async ({ request }) => {
        const badClient = missingClient(request)
        if (badClient) return badClient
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
            return fail(401, 'AUTH_LOGIN_FAILED', '사번 또는 비밀번호가 일치하지 않습니다.')
        }
        if (user.status === 'SUSPENDED') {
            return fail(403, 'AUTH_ACCOUNT_SUSPENDED', '비활성 계정입니다. 관리자에게 문의해 주세요.')
        }
        user.lastLoginAt = seoulNow() // 로그인 성공 때만 — 재발급은 바꾸지 않음(AU-05, 06). 메모리라 새로고침하면 비워짐
        // 로그인마다 새 세션 — 다른 기기의 세션은 그대로. 쿠키 통은 이 사람 것으로 바뀜(브라우저에 쿠키 하나)
        return ok(issueTokens(user, crypto.randomUUID(), Date.now() + SESSION_MS))
    }),

    // AU-06 웹 재발급 — Access 없이, 본문 없이 쿠키(통)만 봄
    http.post(`${AUTH}/refresh`, ({ request }) => {
        const badClient = missingClient(request)
        if (badClient) return badClient
        const cookie = refreshCookie.get()
        const session = cookie ? sessions.findByRefresh(cookie) : null
        const user = db.users.find((u) => u.employeeNumber === session?.employeeNumber)
        // 쿠키 없음(400 아님), 모르는 토큰, 이미 교체된 토큰, 로그아웃한 세션, 12시간 지난 세션을 구분하지 않고 401 하나.
        // 401과 403은 쿠키를 바꾸지 않음(12/14 명세, Set-Cookie 없음): 동시 재발급에서 늦게 온 실패 응답이 다른 탭이 받은 새 쿠키를
        // 지우지 않게. 그래서 쿠키 통을 그대로 둠
        if (!session || !user || session.expiresAt <= Date.now()) {
            return fail(401, 'AUTH_REFRESH_TOKEN_INVALID', '로그인이 만료되었습니다. 다시 로그인해 주세요.')
        }
        if (user.status === 'SUSPENDED') {
            return fail(403, 'AUTH_ACCOUNT_SUSPENDED', '비활성 계정입니다. 관리자에게 문의해 주세요.')
        }
        // 같은 sid, 같은 만료 시각에 토큰만 바꿈(쿠키도 새 값으로)
        return ok(issueTokens(user, session.sid, session.expiresAt))
    }),

    // AU-08 웹 비밀번호 변경 — PENDING, ACTIVE. 명세 순서: 검증(400 VALIDATION_ERROR) → 현재 비밀번호 → 현재와 같음.
    // 화면이 먼저 막는 검사(8~64자, 영문, 숫자, 72바이트)는 흉내 내지 않고 확인 불일치만 — 최종 판단은 서버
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
        // 기존 세션을 모두 지우고 새 세션(만료는 지금부터 12시간), 새 쿠키
        sessions.removeAllOf(user.employeeNumber)
        return ok(issueTokens(user, crypto.randomUUID(), Date.now() + SESSION_MS))
    }),

    // AU-07 웹 로그아웃 — 본인 Access 필요(PENDING도 가능), 본문 없음. 이 세션만 지우고 쿠키도 지움(Max-Age=0)
    http.post(`${AUTH}/logout`, ({ request }) => {
        const accessToken = request.headers.get('Authorization')?.replace('Bearer ', '') ?? ''
        const sid = sessions.sidOfAccess(accessToken)
        // Gateway 흉내(서비스보다 먼저 Access를 봄). 화면은 이 401을 '로그아웃됨'으로 보지 않고 재발급 뒤 다시 요청(AU-03)
        if (!sid) return unauthorized()
        const badClient = missingClient(request)
        if (badClient) return badClient
        sessions.remove(sid)
        refreshCookie.clear()
        return ok(null)
    }),
]
