import { http } from 'msw/http'
import type { UserDetail } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

const USERS = `${env.apiBaseUrl}/api/users`

export const usersHandlers = [
    // US-01 본인 정보 — ACTIVE만. 나중에 /api/users/:employeeNumber(US-03)를 더하면 이 핸들러보다 뒤에 둘 것('me'가 사번으로 잡힘)
    http.get(`${USERS}/me`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') {
            return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        }
        // 비밀번호는 빼고 명세의 사용자 상세 필드만 골라 보냄(satisfies — 필드가 빠지거나 남으면 타입 오류)
        return ok({
            employeeNumber: user.employeeNumber,
            name: user.name,
            position: user.position,
            role: user.role,
            tenancyType: user.tenancyType,
            tenancyCode: user.tenancyCode,
            status: user.status,
            createdAt: user.createdAt,
            lastLoginAt: user.lastLoginAt,
            passwordChangedAt: user.passwordChangedAt,
            passwordChangeRequired: user.passwordChangeRequired,
        } satisfies UserDetail)
    }),
]
