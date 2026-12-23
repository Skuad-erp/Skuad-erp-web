import { http } from 'msw/http'
import {
    ADJUST_MAX_QUANTITY,
    ADJUST_MEMO_MAX,
    ADJUST_REASONS,
    ADJUST_TYPES,
    STOCK_SORT_FIELDS,
    STOCK_STATUSES,
    type AdjustReason,
    type AdjustType,
    type InventoryDashboard,
    type SingleStock,
    type StockAdjustmentResult,
    type StockItemDetail,
    type StockRow,
    type StockSortField,
    type StockSummary,
    type StocktakeMatchRate,
} from '@/shared/api'
import { env } from '@/shared/config'
import { HQ, isValidDate, type Role } from '@/shared/lib'
import { currentUser, db, seoulOffsetDateTime, type MockStock, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

const STOCKS = `${env.apiBaseUrl}/api/stocks`
const ADJUSTMENTS = `${env.apiBaseUrl}/api/stock-adjustments`
const WEEK_MS = 7 * 24 * 60 * 60 * 1000 // 최근 7일 조정
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기

function statusOf(currentQuantity: number, safetyStock: number): StockRow['status'] {
    if (currentQuantity === 0) return 'OUT'
    if (currentQuantity < safetyStock) return 'SHORTAGE'
    if (safetyStock > 0 && currentQuantity > safetyStock * 3) return 'EXCESS'
    return 'NORMAL'
}

function toRow(stock: MockStock): StockRow {
    const item = db.items.find((i) => i.sku === stock.sku)!
    const warehouse = db.warehouses.find((w) => w.warehouseCode === stock.warehouseCode)!
    const safetyStock = stock.safetyStock ?? item.safetyStock // 적용 안전재고
    return {
        sku: stock.sku,
        itemName: item.name,
        category: item.category,
        itemActive: item.active,
        warehouseCode: stock.warehouseCode,
        warehouseName: warehouse.name,
        currentQuantity: stock.currentQuantity,
        safetyStock,
        safetyStockSource: stock.safetyStock === null ? 'ITEM_DEFAULT' : 'WAREHOUSE',
        status: statusOf(stock.currentQuantity, safetyStock),
        location: stock.location,
        lastAdjustedAt: stock.lastAdjustedAt,
    }
}

const isActiveWarehouse = (code: string) => db.warehouses.some((w) => w.warehouseCode === code && w.active)

// 지점 사용자는 자기 지점 창고만. 창고를 고르지 않은 기본 조회는 활성 창고만 봄
// (서버와 같음: 폐점 지점의 빈 재고 행이 '없음'으로 잡히지 않게)
function rowsInScope(user: MockUser, { activeOnly }: { activeOnly: boolean }) {
    const stocks = user.tenancyType === 'BRANCH' ? db.stocks.filter((s) => s.warehouseCode === user.tenancyCode) : db.stocks
    return stocks.filter((s) => !activeOnly || isActiveWarehouse(s.warehouseCode)).map(toRow)
}

// 정렬 값 → 비교할 행 필드. status, safetyRatio는 compare에서 따로 봄
const SORT_KEY = {
    name: 'itemName',
    sku: 'sku',
    warehouse: 'warehouseName',
    currentQuantity: 'currentQuantity',
    safetyStock: 'safetyStock',
    lastAdjustedAt: 'lastAdjustedAt',
} as const satisfies Record<Exclude<StockSortField, 'status' | 'safetyRatio'>, keyof StockRow>

// 상태는 위험한 순, 글자는 한국어 순. 안전재고 대비는 소수 오차 없게 나누지 않고 곱해서 비교
function compare(a: StockRow, b: StockRow, field: StockSortField) {
    if (field === 'status') return STOCK_STATUSES.indexOf(a.status) - STOCK_STATUSES.indexOf(b.status)
    if (field === 'safetyRatio') return a.currentQuantity * b.safetyStock - b.currentQuantity * a.safetyStock
    const x = a[SORT_KEY[field]]
    const y = b[SORT_KEY[field]]
    if (typeof x === 'number' && typeof y === 'number') return x - y
    return String(x).localeCompare(String(y), 'ko')
}

const inScope = (user: MockUser, warehouseCode: string) => user.tenancyType !== 'BRANCH' || warehouseCode === user.tenancyCode

// 보호 API 공통(Gateway 흉내): 로그인, PENDING 검사
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    return { user }
}

// 위쪽 숫자: 검색, 필터와 상관없이 조회 범위 전체, 활성 창고만. 대시보드도 같은 계산이라 IV-01 기본 목록과 숫자가 같음
function summaryOf(user: MockUser): StockSummary {
    const rows = rowsInScope(user, { activeOnly: true })
    return {
        totalSkuCount: new Set(rows.map((r) => r.sku)).size,
        shortageCount: rows.filter((r) => r.status === 'SHORTAGE').length,
        outOfStockCount: rows.filter((r) => r.status === 'OUT').length,
        // 최근 7일 조정 건수. 실재고 일치(변동 0)도 셈
        recentAdjustmentCount: db.adjustments.filter(
            (a) => inScope(user, a.warehouseCode) && isActiveWarehouse(a.warehouseCode) && Date.now() - a.createdAtMs < WEEK_MS,
        ).length,
    }
}

export const inventoryHandlers = [
    // 위쪽 숫자
    http.get(`${STOCKS}/summary`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        return ok(summaryOf(user))
    }),

    // 대시보드 재고 지표(본사만). 서버의 daily, asOf는 웹이 쓰지 않아 주지 않음
    http.get(`${env.apiBaseUrl}/api/inventory/dashboard`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!(HQ as readonly Role[]).includes(user.role)) return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')
        const { shortageCount, outOfStockCount, recentAdjustmentCount } = summaryOf(user)
        return ok({ shortageCount, outOfStockCount, recentAdjustmentCount } satisfies InventoryDashboard)
    }),

    // 부품별 재고 상세: 창고별 재고와 최근 이동 5건. 없는 SKU나 지점에 재고가 없는 부품은 404(존재를 숨김)
    http.get(`${STOCKS}/items/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const sku = String(params.sku).trim().toUpperCase() // 서버처럼 공백 제거, 대문자
        const item = db.items.find((i) => i.sku === sku)
        const rows = rowsInScope(user, { activeOnly: true }).filter((r) => r.sku === sku) // 서버도 상세는 활성 창고만
        if (!item || (user.tenancyType === 'BRANCH' && rows.length === 0)) {
            return fail(404, 'STOCK_NOT_FOUND', '재고 정보를 찾을 수 없습니다.')
        }
        const warehouseCodes = new Set(rows.map((r) => r.warehouseCode))
        // 최신순 5건. 같은 시각이면 나중에 쌓인 것이 위
        const recent = db.movements
            .map((m, order) => ({ m, order }))
            .filter(({ m }) => m.sku === sku && warehouseCodes.has(m.warehouseCode))
            .sort((a, b) => b.m.movedAt.localeCompare(a.m.movedAt) || b.order - a.order)
            .slice(0, 5)
            .map(({ m }) => ({ movedAt: m.movedAt, type: m.type, quantity: m.quantity, actorName: m.actorName }))
        return ok({
            sku,
            itemName: item.name,
            category: item.category,
            unit: item.unit,
            // 창고 순서는 목 가정(현재고 많은 순). 서버가 다른 순서를 주면 화면은 그대로 따름
            warehouses: rows
                .sort((a, b) => b.currentQuantity - a.currentQuantity || a.warehouseCode.localeCompare(b.warehouseCode))
                .map(({ warehouseCode, warehouseName, location, currentQuantity, safetyStock, safetyStockSource, status }) => ({
                    warehouseCode,
                    warehouseName,
                    location,
                    currentQuantity,
                    safetyStock,
                    safetyStockSource,
                    status,
                })),
            recentMovements: recent,
        } satisfies StockItemDetail)
    }),

    // 단건 재고. 반드시 /items/:sku 뒤에 둠: /api/stocks/items/BRK-001도 이 경로에 맞아 MSW는 배열 순서로 가름
    http.get(`${STOCKS}/:warehouseCode/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const warehouseCode = String(params.warehouseCode)
        const sku = String(params.sku).trim().toUpperCase() // 서버처럼 공백 제거, 대문자
        // 없는 창고와 지점 사용자의 다른 창고는 404(존재를 숨김)
        const warehouse = db.warehouses.find((w) => w.warehouseCode === warehouseCode)
        if (!warehouse || (user.tenancyType === 'BRANCH' && warehouseCode !== user.tenancyCode)) {
            return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.')
        }
        const item = db.items.find((i) => i.sku === sku)
        if (!item) return fail(404, 'ITEM_NOT_FOUND', '부품을 찾을 수 없습니다.')
        // 재고 행만 없으면 현재고 0, 부품 기본 안전재고, version null
        const stock = db.stocks.find((s) => s.warehouseCode === warehouseCode && s.sku === sku)
        if (!stock) {
            return ok({ currentQuantity: 0, safetyStock: item.safetyStock, safetyStockSource: 'ITEM_DEFAULT', version: null } satisfies SingleStock)
        }
        const { currentQuantity, safetyStock, safetyStockSource } = toRow(stock)
        return ok({ currentQuantity, safetyStock, safetyStockSource, version: stock.version } satisfies SingleStock)
    }),

    // 창고별 안전재고 수정. 기본값과 같은 숫자를 보내도 창고별 값으로 저장(이동 이력 없음)
    http.patch(`${STOCKS}/:warehouseCode/:sku/safety-stock`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (user.role !== 'ADMIN' && user.role !== 'HQ_MANAGER') return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')
        const stock = db.stocks.find((s) => s.warehouseCode === params.warehouseCode && s.sku === params.sku)
        if (!stock) return fail(404, 'STOCK_NOT_FOUND', '재고 정보를 찾을 수 없습니다.')
        const { safetyStock } = (await request.json()) as { safetyStock?: unknown }
        // 0 이상 정수, 또는 null(부품 기본값 사용). 빠진 값(undefined)도 400
        if (safetyStock !== null && !(Number.isSafeInteger(safetyStock) && (safetyStock as number) >= 0)) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { safetyStock: '0 이상의 정수로 입력해 주세요.' })
        }
        stock.safetyStock = safetyStock as number | null
        return ok(toRow(stock))
    }),

    // 재고 목록
    http.get(STOCKS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams

        // 잘못된 값은 400. 화면은 URL 값을 걸러 보내 보통은 오지 않음
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        // 기본 정렬은 부품명 오름차순
        const sort = (q.get('sort') ?? 'name') as StockSortField
        const direction = q.get('direction') ?? 'asc'
        const keyword = q.get('keyword')?.trim() ?? ''
        const status = q.get('status')
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (!STOCK_SORT_FIELDS.includes(sort)) details.sort = '정렬할 수 없는 항목입니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc 또는 desc여야 합니다.'
        if (keyword.length > 50) details.keyword = '50자 이하로 입력해 주세요.'
        if (status && !(STOCK_STATUSES as readonly string[]).includes(status)) details.status = '알 수 없는 상태입니다.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const warehouseCodes = q.getAll('warehouseCodes')
        // 지점이 남의 창고를 고르면 404. 본사는 없는 코드여도 빈 목록(서버와 같음)
        const foreign = user.tenancyType === 'HQ' ? undefined : warehouseCodes.find((code) => code !== user.tenancyCode)
        if (foreign) return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.', { warehouseCode: foreign })

        const needle = keyword.toLowerCase()
        const filtered = rowsInScope(user, { activeOnly: warehouseCodes.length === 0 }).filter(
            (r) =>
                (!needle || r.itemName.toLowerCase().includes(needle) || r.sku.toLowerCase().includes(needle)) &&
                (warehouseCodes.length === 0 || warehouseCodes.includes(r.warehouseCode)) &&
                (!status || r.status === status),
        )
        const sign = direction === 'desc' ? -1 : 1
        filtered.sort((a, b) => {
            // 최근 조정 없음(null)은 방향과 상관없이 뒤로
            if (sort === 'lastAdjustedAt' && (a.lastAdjustedAt === null) !== (b.lastAdjustedAt === null)) {
                return a.lastAdjustedAt === null ? 1 : -1
            }
            // 안전재고 0은 비율이 없어 방향과 상관없이 뒤로
            if (sort === 'safetyRatio' && (a.safetyStock === 0) !== (b.safetyStock === 0)) {
                return a.safetyStock === 0 ? 1 : -1
            }
            // 같은 값이면 SKU → 창고 코드 순으로 고정(페이지를 넘겨도 행이 섞이지 않게)
            return sign * compare(a, b, sort) || a.sku.localeCompare(b.sku) || a.warehouseCode.localeCompare(b.warehouseCode)
        })

        // 범위 밖 페이지는 빈 items + 전체 수(화면이 마지막 페이지로 다시 요청)
        const pageSize = Number(size)
        return ok({
            items: filtered.slice((page - 1) * pageSize, page * pageSize),
            totalCount: filtered.length,
            totalPages: Math.ceil(filtered.length / pageSize),
        })
    }),

    // 실재고 일치율(ADMIN, HQ_MANAGER). 실재고 보정 조정만 셈, 변동 0이면 일치. 기간은 조정 일시의 서울 날짜, 비우면 그쪽 끝 제한 없음
    http.get(`${ADJUSTMENTS}/stocktake-match-rate`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (user.role !== 'ADMIN' && user.role !== 'HQ_MANAGER') return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')
        const query = new URL(request.url).searchParams
        const startDate = query.get('startDate')
        const endDate = query.get('endDate')
        const details: Record<string, string> = {}
        if (startDate !== null && !isValidDate(startDate)) details.startDate = '날짜 형식이 올바르지 않습니다.'
        if (endDate !== null && !isValidDate(endDate)) details.endDate = '날짜 형식이 올바르지 않습니다.'
        else if (startDate !== null && endDate !== null && startDate > endDate) details.endDate = '종료일은 시작일보다 빠를 수 없습니다.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
        const stocktakes = db.adjustments.filter((a) => {
            const day = a.adjustedAt.slice(0, 10)
            return a.adjustType === 'STOCKTAKE' && (startDate === null || day >= startDate) && (endDate === null || day <= endDate)
        })
        const matchedCount = stocktakes.filter((a) => a.afterQuantity === a.beforeQuantity).length
        return ok({
            startDate,
            endDate,
            stocktakeCount: stocktakes.length,
            matchedCount,
            matchRate: stocktakes.length === 0 ? null : Math.round((matchedCount / stocktakes.length) * 1000) / 10,
        } satisfies StocktakeMatchRate)
    }),

    // 재고 조정(ADMIN, HQ_MANAGER). 순서: 권한 → 칸 → 칸끼리 규칙 → 부품 → 창고 → version 409 → 결과 음수
    http.post(ADJUSTMENTS, async ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (user.role !== 'ADMIN' && user.role !== 'HQ_MANAGER') return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')

        // version 칸이 빠지거나 본문이 깨지면 칸 오류가 아니라 형식 오류
        const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
        if (body === null || typeof body !== 'object' || !('version' in body)) {
            return fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
        }
        const { sku, warehouseCode, adjustType, quantity, reason, memo = null, version } = body
        const blank = (value: unknown) => typeof value !== 'string' || value.trim() === ''
        // 서버는 칸 하나씩 보는 검사에서 걸리면 거기서 400, 통과해야 칸끼리 엮인 규칙을 봄
        const details: Record<string, string> = {}
        if (blank(sku)) details.sku = '필수 값입니다.'
        if (blank(warehouseCode)) details.warehouseCode = '필수 값입니다.'
        if (adjustType == null) details.adjustType = '필수 값입니다.'
        else if (!(ADJUST_TYPES as readonly unknown[]).includes(adjustType)) {
            details.adjustType = 'INCREASE, DECREASE, STOCKTAKE 중 하나여야 합니다.'
        }
        if (!Number.isSafeInteger(quantity)) details.quantity = '필수 값입니다.'
        else if ((quantity as number) < 0) details.quantity = '0 이상이어야 합니다.'
        else if ((quantity as number) > ADJUST_MAX_QUANTITY) details.quantity = `${ADJUST_MAX_QUANTITY} 이하여야 합니다.`
        if (reason == null) details.reason = '필수 값입니다.'
        else if (!(ADJUST_REASONS as readonly unknown[]).includes(reason)) {
            details.reason = 'MISSING_INBOUND, DAMAGED, STOCKTAKE, RETURNED, OTHER 중 하나여야 합니다.'
        }
        if (memo !== null && !(typeof memo === 'string' && memo.length <= ADJUST_MEMO_MAX)) details.memo = `${ADJUST_MEMO_MAX}자 이하여야 합니다.`
        if (!(version === null || (Number.isSafeInteger(version) && (version as number) >= 0))) details.version = '0 이상이어야 합니다.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const normalized = (sku as string).trim().toUpperCase() // 서버처럼 공백 제거, 대문자
        const savedMemo = typeof memo === 'string' && memo.trim() !== '' ? memo.trim() : null // 공백뿐인 메모는 없는 것으로
        if (!/^[A-Z0-9-]{1,50}$/.test(normalized)) details.sku = '형식이 올바르지 않은 SKU입니다.'
        if (adjustType !== 'STOCKTAKE' && (quantity as number) < 1) details.quantity = '증가, 감소 수량은 1 이상이어야 합니다.'
        if (reason === 'OTHER' && savedMemo === null) details.memo = '사유가 기타면 메모를 입력해 주세요.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const item = db.items.find((i) => i.sku === normalized)
        if (!item) return fail(404, 'ITEM_NOT_FOUND', '부품을 찾을 수 없습니다.', { sku: normalized })
        if (!item.active) return fail(400, 'ITEM_INACTIVE', '비활성 부품은 조정할 수 없습니다.', { sku: normalized })
        const code = (warehouseCode as string).trim().toUpperCase()
        const warehouse = db.warehouses.find((w) => w.warehouseCode === code)
        if (!warehouse) return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.', { warehouseCode: code })
        if (!warehouse.active) return fail(400, 'WAREHOUSE_INACTIVE', '비활성 창고입니다.', { warehouseCode: warehouse.warehouseCode })

        // 화면이 본 version과 다르면 409와 현재 재고. null은 재고 행이 없을 때만 맞음(있으면 먼저 만든 사람이 있음)
        let stock = db.stocks.find((s) => s.warehouseCode === warehouse.warehouseCode && s.sku === item.sku)
        if ((stock?.version ?? null) !== version) {
            return fail(409, 'STOCK_VERSION_CONFLICT', '다른 사용자가 먼저 조정했습니다. 현재 재고를 확인한 뒤 다시 저장해 주세요.', {
                currentQuantity: stock?.currentQuantity ?? 0,
                version: stock?.version ?? null,
            })
        }
        const before = stock?.currentQuantity ?? 0
        const amount = quantity as number
        const type = adjustType as AdjustType
        const after = type === 'INCREASE' ? before + amount : type === 'DECREASE' ? before - amount : amount
        if (after < 0) return fail(400, 'ADJUSTMENT_NEGATIVE_RESULT', '조정 결과가 0보다 작아 저장할 수 없습니다.', { currentQuantity: before })

        // 재고 행이 없으면 새로 만듦(안전재고는 부품 기본값)
        if (!stock) {
            stock = { sku: item.sku, warehouseCode: warehouse.warehouseCode, currentQuantity: 0, safetyStock: null, location: null, lastAdjustedAt: null, version: 0 }
            db.stocks.push(stock)
        }
        const adjustedAt = seoulOffsetDateTime()
        const year = adjustedAt.slice(0, 4)
        const sequence = db.adjustments.filter((a) => a.adjustmentNo.startsWith(`ADJ-${year}-`)).length + 1
        const adjustmentNo = `ADJ-${year}-${String(sequence).padStart(4, '0')}`
        // 실재고 일치(변동 0)도 최근 조정 일시를 고쳐 version이 오름
        stock.currentQuantity = after
        stock.version += 1
        stock.lastAdjustedAt = adjustedAt
        db.adjustments.push({
            adjustmentNo,
            sku: item.sku,
            warehouseCode: warehouse.warehouseCode,
            adjustType: type,
            requestedQuantity: amount,
            beforeQuantity: before,
            afterQuantity: after,
            reason: reason as AdjustReason,
            memo: savedMemo,
            actorEmployeeNo: user.employeeNumber,
            actorName: user.name,
            adjustedAt,
            createdAtMs: Date.now(),
        })
        // 수량이 바뀐 경우에만 이동 이력 1건. 실재고 일치는 조정 기록만
        if (after !== before) {
            db.movements.push({
                sku: item.sku,
                warehouseCode: warehouse.warehouseCode,
                type: 'ADJUST',
                quantity: after - before,
                reason: reason as AdjustReason,
                sourceType: 'ADJ',
                sourceNo: adjustmentNo,
                actorEmployeeNo: user.employeeNumber,
                actorName: user.name,
                movedAt: adjustedAt,
            })
        }
        const result: StockAdjustmentResult = {
            adjustmentNo,
            sku: item.sku,
            warehouseCode: warehouse.warehouseCode,
            adjustType: type,
            beforeQuantity: before,
            currentQuantity: after,
            delta: after - before,
            version: stock.version,
        }
        return ok(result)
    }),
]
