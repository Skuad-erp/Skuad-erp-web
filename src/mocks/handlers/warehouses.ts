import { http } from 'msw/http'
import type { WarehouseOption } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { ok, unauthorized } from '../respond'

export const warehousesHandlers = [
    // WH-API-06 재고 조회용 창고 선택 — 전원, 활성 창고만, 지점은 자기 지점만. 코드 순(본사 WH-HQ-* → 지점 WH-BR-*)
    http.get(`${env.apiBaseUrl}/api/warehouses/options`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        const options = db.warehouses
            .filter((w) => w.active && (user.tenancyType === 'HQ' || w.warehouseCode === user.tenancyCode))
            .sort((a, b) => b.type.localeCompare(a.type) || a.warehouseCode.localeCompare(b.warehouseCode))
            .map((w): WarehouseOption => ({ warehouseCode: w.warehouseCode, name: w.name }))
        return ok(options)
    }),
]
