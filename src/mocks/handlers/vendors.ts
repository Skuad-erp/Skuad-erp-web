import { http } from 'msw/http'
import type { VendorOption } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { ok, unauthorized } from '../respond'

export const vendorsHandlers = [
    // 활성 공급사 선택지(VD-06): 활성만, 페이지 없는 배열. 순서는 서버 쿼리를 못 봐서 코드 순(목 가정)
    http.get(`${env.apiBaseUrl}/api/vendors/active-options`, ({ request }) => {
        if (!currentUser(request)) return unauthorized()
        const options = db.vendors
            .filter((v) => v.active)
            .sort((a, b) => a.vendorCode.localeCompare(b.vendorCode))
            .map((v): VendorOption => ({ vendorCode: v.vendorCode, name: v.name }))
        return ok(options)
    }),
]
