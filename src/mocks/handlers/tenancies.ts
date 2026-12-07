import { http } from 'msw/http'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { ok, unauthorized } from '../respond'

export const tenanciesHandlers = [
    // TN-API-01 소속 목록 — 전원(로그인만 필요). 기본은 활성만, includeInactive=true면 비활성 지점 포함
    http.get(`${env.apiBaseUrl}/api/tenancies`, ({ request }) => {
        if (!currentUser(request)) return unauthorized()
        const includeInactive = new URL(request.url).searchParams.get('includeInactive') === 'true'
        return ok(includeInactive ? db.tenancies : db.tenancies.filter((t) => t.active))
    }),
]
