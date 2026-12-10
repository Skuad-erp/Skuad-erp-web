import { http } from 'msw/http'
import type { ItemRow } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db } from '../db'
import { fail, ok, unauthorized } from '../respond'

const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기(설계 8장 Pagination)

export const itemsHandlers = [
    // IT-API-02 부품 목록 — 전원. 검색(부품명 · SKU 부분 일치, 대소문자 무시) · 상태 필터 · 페이지(FR-IT-03).
    // 정렬은 기본(부품명 오름차순)만 — 정렬을 바꾸는 화면(IM-01)을 만들 때 더함
    http.get(`${env.apiBaseUrl}/api/items`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        const q = new URL(request.url).searchParams

        // 잘못된 값은 400(재고 목록과 같은 규칙). 화면은 정해진 값만 보내 보통은 오지 않음
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const keyword = q.get('keyword')?.trim() ?? ''
        const status = q.get('status')
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (status && status !== 'ACTIVE' && status !== 'INACTIVE') details.status = '알 수 없는 상태입니다.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const needle = keyword.toLowerCase()
        const filtered = db.items
            .filter(
                (i) =>
                    (!needle || i.name.toLowerCase().includes(needle) || i.sku.toLowerCase().includes(needle)) &&
                    (!status || i.active === (status === 'ACTIVE')),
            )
            // 부품명 → SKU(같은 이름 · 다른 규격이 있어 페이지를 넘겨도 순서가 섞이지 않게 — FR-IT-02)
            .sort((a, b) => a.name.localeCompare(b.name, 'ko') || a.sku.localeCompare(b.sku))

        const pageSize = Number(size)
        return ok({
            items: filtered.slice((page - 1) * pageSize, page * pageSize).map(
                (i): ItemRow => ({
                    sku: i.sku,
                    name: i.name,
                    category: i.category,
                    unit: i.unit,
                    unitPrice: i.unitPrice,
                    defaultSafetyStock: i.safetyStock,
                    active: i.active,
                }),
            ),
            totalCount: filtered.length,
            totalPages: Math.ceil(filtered.length / pageSize),
        })
    }),
]
