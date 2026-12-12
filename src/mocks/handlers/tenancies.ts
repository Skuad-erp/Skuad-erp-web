import { http } from 'msw/http'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { ok, unauthorized } from '../respond'

export const tenanciesHandlers = [
    // TN-API-01 소속 목록 — 전원(로그인만 필요). 기본은 활성만, includeInactive=true면 비활성 지점 포함.
    // data는 서버와 같은 { items, totalCount }(팀 목록 규칙, 페이지 없음, 이슈 #87)
    http.get(`${env.apiBaseUrl}/api/tenancies`, ({ request }) => {
        if (!currentUser(request)) return unauthorized()
        const includeInactive = new URL(request.url).searchParams.get('includeInactive') === 'true'
        const items = includeInactive ? db.tenancies : db.tenancies.filter((t) => t.active)
        return ok({ items, totalCount: items.length })
    }),
]
