import { http } from 'msw/http'
import type { WarehouseOption, WarehouseRow } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { fail, ok, unauthorized } from '../respond'

const PAGE_SIZES = ['10', '20', '50'] // 창고 목록은 최대 50(WH-API-02)

// 두 API 모두 비밀번호 변경 전(PENDING)은 403(다른 목 도메인과 같음). 화면은 라우트 가드가 막지만 목도 서버처럼 거절
const PASSWORD_CHANGE_REQUIRED = () => fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')

export const warehousesHandlers = [
    // WH-API-06 재고 조회용 창고 선택 — 전원, 활성 창고만, 지점은 자기 지점만. 코드 순(본사 WH-HQ-* → 지점 WH-BR-*)
    http.get(`${env.apiBaseUrl}/api/warehouses/options`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return PASSWORD_CHANGE_REQUIRED()
        const options = db.warehouses
            .filter((w) => w.active && (user.tenancyType === 'HQ' || w.warehouseCode === user.tenancyCode))
            .sort((a, b) => b.type.localeCompare(a.type) || a.warehouseCode.localeCompare(b.warehouseCode))
            .map((w): WarehouseOption => ({ warehouseCode: w.warehouseCode, name: w.name }))
        return ok(options)
    }),

    // WH-API-02 창고 목록 — 전원(메인 API 명세. 지점도 자기 지점만으로 줄이지 않음). 지금은 IV-03 필터가 쓰는 페이지와 상태만,
    // 검색, 유형, 정렬은 WH-01 때. 상태는 빼면 전체(shared/api/warehouses.ts 가정). 순서는 선택 목록과 같음(본사 → 지점, 코드 순)
    http.get(`${env.apiBaseUrl}/api/warehouses`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return PASSWORD_CHANGE_REQUIRED()
        const q = new URL(request.url).searchParams
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const status = q.get('status')
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (status !== null && status !== 'ACTIVE' && status !== 'INACTIVE') details.status = '알 수 없는 상태입니다.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const rows = db.warehouses
            .filter((w) => status === null || w.active === (status === 'ACTIVE'))
            .sort((a, b) => b.type.localeCompare(a.type) || a.warehouseCode.localeCompare(b.warehouseCode))
            .map(({ warehouseCode, name, type, active }): WarehouseRow => ({ warehouseCode, name, type, active }))
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),
]
