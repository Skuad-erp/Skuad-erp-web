import { http } from 'msw/http'
import {
    MOVEMENT_DEFAULT_DAYS,
    MOVEMENT_MAX_DAYS,
    MOVEMENT_PAGE_SIZES,
    MOVEMENT_SEARCH_TYPES,
    MOVEMENT_SORT_FIELDS,
    MOVEMENT_TYPES,
    type MovementRow,
    type MovementSortField,
} from '@/shared/api'
import { env } from '@/shared/config'
import { addDays, isValidDate, seoulToday } from '@/shared/lib'
import { currentUser, db, type MockMovement } from '../db'
import { fail, ok, unauthorized } from '../respond'

// MV-API-01 재고 이동 이력 목록. 서버(Inventory)에 공개 API가 아직 없어(12/17) 검사 순서, 문구, 오류 코드는 재고 목록 목(inventory.ts)과
// 구매 주문 목록 목의 기간 검사를 따른 가정. 재고 목록과 따로 둔 이유: 실서버가 여는 날이 달라(재고 12/16, 이력 12/17)
// VITE_MOCK_OFF로 따로 끌 수 있게(handlers/index.ts의 movements)

const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

function toRow(m: MockMovement, movementId: number): MovementRow {
    const item = db.items.find((i) => i.sku === m.sku)!
    const warehouse = db.warehouses.find((w) => w.warehouseCode === m.warehouseCode)!
    return {
        movementId,
        occurredAt: m.movedAt,
        sku: m.sku,
        itemName: item.name,
        warehouseCode: m.warehouseCode,
        warehouseName: warehouse.name,
        type: m.type,
        quantity: m.quantity,
        reason: m.reason,
        sourceType: m.sourceType,
        sourceNo: m.sourceNo,
        actorEmployeeNo: m.actorEmployeeNo,
        actorName: m.actorName,
    }
}

// 일시는 분까지라 같은 분에 쌓인 줄이 많음(입고 한 번에 품목 수만큼) → 쌓인 순서(id)까지 봐서 방향을 따름
function compare(a: MovementRow, b: MovementRow, field: MovementSortField) {
    switch (field) {
        case 'occurredAt':
            return a.occurredAt.localeCompare(b.occurredAt) || a.movementId - b.movementId
        case 'name':
            return a.itemName.localeCompare(b.itemName, 'ko')
        case 'warehouse':
            return a.warehouseName.localeCompare(b.warehouseName, 'ko')
        case 'type':
            return MOVEMENT_TYPES.indexOf(a.type) - MOVEMENT_TYPES.indexOf(b.type) // 유형 순서(입고, 출고, 조정, 현장 사용)
        case 'quantity':
            return a.quantity - b.quantity // 부호 포함 값 그대로(출고 -30이 입고 +5보다 작음)
        case 'actor':
            return a.actorName.localeCompare(b.actorName, 'ko')
    }
}

export const movementsHandlers = [
    http.get(`${env.apiBaseUrl}/api/stock-movements`, ({ request }) => {
        // 보호 API 공통 앞부분(재고 목록 목과 같은 Gateway 흉내)
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')

        const q = new URL(request.url).searchParams
        const page = Number(q.get('page') ?? '1')
        const size = Number(q.get('size') ?? '50')
        // 기본 정렬은 일시 최신순(화면 명세 IV-03)
        const sort = (q.get('sort') ?? 'occurredAt') as MovementSortField
        const direction = q.get('direction') ?? 'desc'
        const keyword = q.get('keyword')?.trim() ?? ''
        const warehouseCodes = q.getAll('warehouseCodes')
        const types = q.getAll('types')
        const startDate = q.get('startDate')
        const endDate = q.get('endDate')

        // 잘못된 값은 400. 화면은 URL 값을 걸러 보내 보통은 오지 않음
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!(MOVEMENT_PAGE_SIZES as readonly number[]).includes(size)) details.size = '20, 50, 100 중 하나여야 합니다.'
        if (!MOVEMENT_SORT_FIELDS.includes(sort)) details.sort = '정렬할 수 없는 항목입니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc 또는 desc여야 합니다.'
        if (keyword.length > 50) details.keyword = '50자 이하로 입력해 주세요.'
        // 서버처럼 조회 유형은 입고, 출고, 조정만(현장 사용은 서버에 아직 없어 400, #110)
        if (!types.every((t) => (MOVEMENT_SEARCH_TYPES as readonly string[]).includes(t))) details.types = '알 수 없는 유형입니다.'
        if (startDate !== null && !isValidDate(startDate)) details.startDate = '날짜 형식이 올바르지 않습니다.'
        if (endDate !== null && !isValidDate(endDate)) details.endDate = '날짜 형식이 올바르지 않습니다.'
        if (Object.keys(details).length > 0) return invalid(details)

        // 기간: 종료일이 없으면 오늘, 시작일이 없으면 그날 포함 30일. 기간 오류는 종료일을 보냈으면 그 칸, 아니면 시작일 칸(구매 주문 목과 같음)
        const to = endDate ?? seoulToday()
        const from = startDate ?? addDays(to, -(MOVEMENT_DEFAULT_DAYS - 1))
        const rangeField = endDate === null ? 'startDate' : 'endDate'
        if (from > to) return invalid({ [rangeField]: '시작일은 종료일보다 늦을 수 없습니다.' })
        if (to > addDays(from, MOVEMENT_MAX_DAYS - 1)) return invalid({ [rangeField]: '조회 기간은 최대 365일입니다.' })

        // 창고: 없는 코드, 지점 사용자의 다른 창고는 404(존재를 숨김, 화면 명세 IV-03 '404(다른 지점): 찾을 수 없음').
        // 비활성 창고는 거르지 않음(FR-MV-03 '비활성 창고 포함')
        const visible = (code: string) =>
            db.warehouses.some((w) => w.warehouseCode === code) && (user.tenancyType === 'HQ' || code === user.tenancyCode)
        if (!warehouseCodes.every(visible)) return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.')

        const needle = keyword.toLowerCase()
        const rows = db.movements
            .map((m, index) => toRow(m, index + 1))
            .filter((r) => {
                const day = r.occurredAt.slice(0, 10)
                return (
                    // 지점 사용자는 자기 지점 창고만(MV-API-01 '지점은 자기 지점')
                    (user.tenancyType === 'HQ' || r.warehouseCode === user.tenancyCode) &&
                    day >= from &&
                    day <= to &&
                    (!needle || r.itemName.toLowerCase().includes(needle) || r.sku.toLowerCase().includes(needle)) &&
                    (warehouseCodes.length === 0 || warehouseCodes.includes(r.warehouseCode)) &&
                    (types.length === 0 || types.includes(r.type))
                )
            })
        // 다른 항목이 같으면 최신 먼저(일시, id) — 페이지를 넘겨도 줄이 섞이지 않게 끝까지 순서를 정함
        const sign = direction === 'desc' ? -1 : 1
        rows.sort((a, b) => sign * compare(a, b, sort) || b.occurredAt.localeCompare(a.occurredAt) || b.movementId - a.movementId)

        // 범위 밖 페이지는 빈 items + 전체 수(화면이 마지막 페이지로 다시 요청)
        return ok({
            items: rows.slice((page - 1) * size, page * size),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / size),
        })
    }),
]
