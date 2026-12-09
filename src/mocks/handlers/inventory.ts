import { http } from 'msw/http'
import {
    STOCK_SORT_FIELDS,
    STOCK_STATUSES,
    type SingleStock,
    type StockItemDetail,
    type StockRow,
    type StockSortField,
    type StockSummary,
} from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db, type MockStock, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

const STOCKS = `${env.apiBaseUrl}/api/stocks`
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기(설계 8장 Pagination)

// 재고 상태(FR-ST-02) — 응답 때마다 계산해 출고 · 도착 · 조정 뒤에도 맞게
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

// 조회 범위 — 지점 사용자는 자기 지점 창고만(ST-API-01 · 02 '지점은 자기 지점')
function rowsInScope(user: MockUser) {
    const stocks = user.tenancyType === 'BRANCH' ? db.stocks.filter((s) => s.warehouseCode === user.tenancyCode) : db.stocks
    return stocks.map(toRow)
}

// 정렬 값(서버 sort 값) → 비교할 행 필드. name · warehouse만 필드 이름과 다름.
// status · safetyRatio는 행 필드를 그대로 비교하지 않아 compare에서 따로
const SORT_KEY = {
    name: 'itemName',
    sku: 'sku',
    warehouse: 'warehouseName',
    currentQuantity: 'currentQuantity',
    safetyStock: 'safetyStock',
    lastAdjustedAt: 'lastAdjustedAt',
} as const satisfies Record<Exclude<StockSortField, 'status' | 'safetyRatio'>, keyof StockRow>

// 정렬 값 — 상태는 위험한 순(없음 → 부족 → 정상 → 과잉), 글자는 한국어 순.
// 안전재고 대비는 현재고 ÷ 적용 안전재고 — 나누지 않고 곱해서 비교(소수 오차 없이). 안전재고 0인 행은 sort 쪽에서 먼저 뒤로 보냄
function compare(a: StockRow, b: StockRow, field: StockSortField) {
    if (field === 'status') return STOCK_STATUSES.indexOf(a.status) - STOCK_STATUSES.indexOf(b.status)
    if (field === 'safetyRatio') return a.currentQuantity * b.safetyStock - b.currentQuantity * a.safetyStock
    const x = a[SORT_KEY[field]]
    const y = b[SORT_KEY[field]]
    if (typeof x === 'number' && typeof y === 'number') return x - y
    return String(x).localeCompare(String(y), 'ko')
}

// 보호 API 공통 앞부분: 로그인 · 비밀번호 변경 필요(users.ts /me와 같은 Gateway 흉내)
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    return { user }
}

export const inventoryHandlers = [
    // ST-API-02 위쪽 숫자 — 조회 범위 전체 기준(검색 · 필터 무관, FR-ST-03). /api/stocks보다 앞에 둬도 뒤에 둬도 겹치지 않음(경로 끝이 다름)
    http.get(`${STOCKS}/summary`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const rows = rowsInScope(user)
        return ok({
            totalSkuCount: new Set(rows.map((r) => r.sku)).size,
            shortageCount: rows.filter((r) => r.status === 'SHORTAGE').length,
            outOfStockCount: rows.filter((r) => r.status === 'OUT').length,
            recentAdjustmentCount: 0, // 조정 이력은 IV-02를 만들 때 더함 — 시드(초기 재고)는 조정이 아님
        } satisfies StockSummary)
    }),

    // ST-API-03 부품별 재고 상세 — 조회 범위 안의 창고별 재고 + 최근 이동 5건(FR-ST-04).
    // 지점 사용자에게 자기 창고 재고가 없는 부품 · 없는 SKU는 404(존재를 숨김 — 화면 명세 IV-01 '404(다른 지점): 찾을 수 없음')
    http.get(`${STOCKS}/items/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const sku = String(params.sku).trim().toUpperCase() // 서버처럼 공백 제거 · 대문자(설계 7장 SKU)
        const item = db.items.find((i) => i.sku === sku)
        const rows = rowsInScope(user).filter((r) => r.sku === sku)
        if (!item || (user.tenancyType === 'BRANCH' && rows.length === 0)) {
            return fail(404, 'STOCK_NOT_FOUND', '재고 정보를 찾을 수 없습니다.')
        }
        const warehouseCodes = new Set(rows.map((r) => r.warehouseCode))
        // 최신순 5건 — 같은 시각이면 나중에 쌓인 것이 위(배열 끝이 최근)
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
            // 창고 순서(목 가정): 현재고 많은 순 → 창고 코드 — Figma 패널이 이 순서. 서버가 다른 순서를 주면 화면은 그대로 따름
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

    // ST-API-04 단건 재고(FR-ST-05) — 전원, 지점은 자기 지점 창고만.
    // 반드시 위의 부품별 상세(/items/:sku) 뒤에 둠: 두 경로 모두 /api/stocks 아래 두 칸이라 /api/stocks/items/BRK-001도
    // 여기에 맞음. MSW는 배열 앞의 핸들러가 먼저 응답해서 순서로 가름(서버 Spring은 고정 경로 items를 먼저 고름)
    http.get(`${STOCKS}/:warehouseCode/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const warehouseCode = String(params.warehouseCode)
        const sku = String(params.sku).trim().toUpperCase() // 서버처럼 공백 제거 · 대문자(설계 7장 SKU)
        // 없는 창고 · 지점 사용자의 다른 창고는 404(존재를 숨김 — 재고 목록과 같은 기준)
        const warehouse = db.warehouses.find((w) => w.warehouseCode === warehouseCode)
        if (!warehouse || (user.tenancyType === 'BRANCH' && warehouseCode !== user.tenancyCode)) {
            return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.')
        }
        const item = db.items.find((i) => i.sku === sku)
        if (!item) return fail(404, 'ITEM_NOT_FOUND', '부품을 찾을 수 없습니다.')
        // 창고 · SKU는 있는데 재고 행만 없으면 현재고 0 · 부품 기본 안전재고 · ITEM_DEFAULT · version null(FR-ST-05, 12/8 길선아 확정)
        const stock = db.stocks.find((s) => s.warehouseCode === warehouseCode && s.sku === sku)
        if (!stock) {
            return ok({ currentQuantity: 0, safetyStock: item.safetyStock, safetyStockSource: 'ITEM_DEFAULT', version: null } satisfies SingleStock)
        }
        const { currentQuantity, safetyStock, safetyStockSource } = toRow(stock)
        return ok({ currentQuantity, safetyStock, safetyStockSource, version: stock.version } satisfies SingleStock)
    }),

    // ST-API-05 창고별 안전재고 수정(FR-ST-06) — 관리 권한(ADMIN · HQ_MANAGER), 이동 이력 없음.
    // 응답 '수정 결과' 모양은 상세 명세 대기 — 가정: 바뀐 행. 부품 기본값과 같은 숫자를 보내도 창고별 값으로 저장
    // (시드 적재 때만 같은 값을 기본으로 봄 — db.ts 목 전용 가정)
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

    // ST-API-01 재고 목록 — 검색 · 창고 · 상태 필터, 서버 정렬, 페이지
    http.get(STOCKS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams

        // 잘못된 값은 400(User/Auth 상세 명세 목록 규칙과 같게). 화면은 URL 값을 걸러 보내 보통은 오지 않음
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        // 정렬은 sort=<값>&direction=asc|desc(소문자, 12/8 길선아 확정). 기본은 부품명 오름차순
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

        // 창고: 없는 코드 · 지점 사용자의 다른 창고는 404(존재를 숨김 — 화면 명세 IV-01 '404(다른 지점): 찾을 수 없음')
        const warehouseCodes = q.getAll('warehouseCodes')
        const visible = (code: string) =>
            db.warehouses.some((w) => w.warehouseCode === code) && (user.tenancyType === 'HQ' || code === user.tenancyCode)
        if (!warehouseCodes.every(visible)) return fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.')

        const needle = keyword.toLowerCase()
        const filtered = rowsInScope(user).filter(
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
            // 안전재고 0은 비율이 없어 방향과 상관없이 뒤로(handoff 5장 12/8 E-1 — 서버 확정 전 목 가정)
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
]
