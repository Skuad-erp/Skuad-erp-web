import { http } from 'msw/http'
import {
    SALES_ORDER_DEFAULT_DAYS,
    SALES_ORDER_DIFFERENCE_REASONS,
    SALES_ORDER_MAX_DAYS,
    SALES_ORDER_REJECT_REASONS,
    SALES_ORDER_STATUSES,
    type CreateSalesOrderResult,
    type SalesDashboard,
    type SalesOrderActionResult,
    type SalesOrderDetail,
    type SalesOrderDifferenceReason,
    type SalesOrderRejectReason,
    type SalesOrderRow,
    type SalesOrderSortField,
    type SalesOrderStatus,
    type SalesOrderSummary,
    type SalesOrderWaiting,
    type StockInsufficientDetails,
} from '@/shared/api'
import { env } from '@/shared/config'
import { BRANCH, HQ, HQ_MANAGERS, type Role } from '@/shared/lib'
import { currentUser, db, seoulDateTime, seoulNow, seoulOffsetDateTime, type MockSalesOrder, type MockUser } from '../db'
import { delayDaysOf, itemSummaryOf } from '../dashboard'
import { fail, ok, unauthorized } from '../respond'

const SALES_ORDERS = `${env.apiBaseUrl}/api/sales-orders`
const MAX_LINES = 100 // FR-SO-02 품목 1~100줄
const MAX_MEMO = 500 // FR-SO-02 메모 최대 500자(거절 메모 FR-SO-07, 도착 차이 메모 FR-SO-10도 500자)
const MAX_DESIRED_DAYS = 60 // FR-SO-02 도착 희망일은 오늘부터 60일 뒤까지
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기(설계 8장 Pagination)
const DEFAULT_STATUSES: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED', 'RECEIVED'] // 기본은 거절 · 취소 제외
const OPEN_STATUSES: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED'] // 지연을 세는 상태(진행 중)
const DASHBOARD_LATEST = 7 // 대시보드 할 일 줄 수(FR-SO-14 '상태별 최신 7건')

// yyyy-MM-dd에 날짜를 더함. UTC 자정으로 계산해 서머타임 · 시간대와 상관없이 날짜만 옮김
function addDays(date: string, days: number) {
    const d = new Date(`${date}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
}

// 모양(yyyy-MM-dd)과 실제 있는 날짜를 함께 봄 — 13월 · 32일은 Invalid Date(시간 값이 NaN — 그대로 addDays에 넘기면
// toISOString이 RangeError를 던져 400이 아니라 핸들러 오류, PR #36 리뷰), 2월 30일은 3월 2일로 넘어가 값이 달라짐
function isDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    return !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) && addDays(value, 0) === value
}

// 다음 SO 번호 — 지금 가장 큰 일련번호 + 1(시드 SO-2026-0001~0006 → 새 요청은 0007부터). 연도는 서울 기준 올해
function nextSoNumber() {
    const max = Math.max(0, ...db.salesOrders.map((o) => Number(o.soNumber.split('-')[2])))
    return `SO-${seoulNow().slice(0, 4)}-${String(max + 1).padStart(4, '0')}`
}

// 보호 API 공통 앞부분: 로그인 · 비밀번호 변경 필요(재고 목록과 같은 Gateway 흉내)
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    return { user }
}

// 조회 범위 — 본사는 전사, 지점은 자기 지점 발주(작성자와 상관없이 — FR-SO-03 · 04)
const ordersInScope = (user: MockUser) =>
    user.tenancyType === 'BRANCH' ? db.salesOrders.filter((o) => o.toWarehouseCode === user.tenancyCode) : db.salesOrders

// 처리 요청(승인, 거절, 취소) 공통 문구 — 오류 코드는 Sales 상세 명세 대기(가정, handoff 7장 신다솔). 화면은 코드로 나누지 않고
// 서버 문구 토스트 + 재조회만 함(12/2)이라 이름이 달라도 화면은 그대로
const accessDenied = () => fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')
// 오류 코드는 Sales 서버와 같게(SalesOrderController SO_NOT_FOUND, ApiExceptionHandler SO_STATUS_CONFLICT, #112)
const notFound = () => fail(404, 'SO_NOT_FOUND', '발주 요청을 찾을 수 없습니다.')
const statusConflict = () => fail(409, 'SO_STATUS_CONFLICT', '이미 처리된 발주 요청입니다. 바뀐 상태를 확인해 주세요.')
const isHqManager = (role: Role) => (HQ_MANAGERS as readonly Role[]).includes(role)
const isHq = (role: Role) => (HQ as readonly Role[]).includes(role)
const isBranch = (role: Role) => (BRANCH as readonly Role[]).includes(role)
const isDifferenceReason = (value: unknown): value is SalesOrderDifferenceReason =>
    (SALES_ORDER_DIFFERENCE_REASONS as readonly unknown[]).includes(value)
const actionResult = (order: MockSalesOrder) => ok<SalesOrderActionResult>({ soNumber: order.soNumber, status: order.status })

// 지연 — 도착 희망일이 오늘(서울)보다 앞선 진행 중 주문(화면 명세 SO-01). 희망일이 없는 시드는 빠짐
const isDelayed = (order: MockSalesOrder, today: string) =>
    OPEN_STATUSES.includes(order.status) && order.requestedDeliveryDate !== null && order.requestedDeliveryDate < today

// 금액 = 단가 x 요청 수량(서버 lineAmount, totalAmount와 같은 계산)
const lineAmountOf = (line: MockSalesOrder['lines'][number]) => line.unitPrice * line.orderedQuantity
const totalAmountOf = (order: MockSalesOrder) => order.lines.reduce((sum, line) => sum + lineAmountOf(line), 0)

// 목록 줄 — 서버 SalesOrderListItemResponse 모양(Sales #15, #112). 요청자 이름과 역할은 서버처럼 본사 조회만.
// 서버 시드 주문은 이름과 역할이 null이지만(요청 때 저장한 값이 없음) 목은 시드에도 채워 SO-01 열을 보며 개발함
function toRow(order: MockSalesOrder, headquartersView: boolean): SalesOrderRow {
    const requester = db.users.find((u) => u.employeeNumber === order.requestedBy)
    const units = new Set(order.lines.map((l) => l.unit))
    const single = units.size === 1
    return {
        soNumber: order.soNumber,
        requestedDate: order.requestedDate,
        requestedDeliveryDate: order.requestedDeliveryDate,
        lineCount: order.lines.length,
        totalQuantity: single ? order.lines.reduce((sum, l) => sum + l.orderedQuantity, 0) : null,
        totalQuantityUnit: single ? [...units][0] : null,
        status: order.status,
        branchCode: order.toWarehouseCode,
        totalAmount: totalAmountOf(order),
        requesterEmployeeNumber: order.requestedBy, // 상세 requestedBy와 같은 값
        requesterName: headquartersView ? (requester?.name ?? null) : null,
        requesterRole: headquartersView ? (requester?.role ?? null) : null,
    }
}

// 사번 → 목 사용자(이름, 직급). 사번이 없으면(시드에 없는 처리 정보) undefined
const userOf = (employeeNumber: string | null) => (employeeNumber ? db.users.find((u) => u.employeeNumber === employeeNumber) : undefined)

// 출고 창고 현재고 = 가용 재고(무예약 — D-18). 재고 행이 없으면 0.
// 서버는 Inventory 연동 전이라 지금 늘 null(신다솔 ⑯)이지만, 목은 숫자를 줘서 부족 표시와 잠금을 개발하고 확인함
const stockOf = (order: MockSalesOrder, sku: string) =>
    db.stocks.find((s) => s.warehouseCode === order.fromWarehouseCode && s.sku === sku)?.currentQuantity ?? 0

// 출고 창고 현재고가 요청 수량보다 적은 줄 — 승인과 출고가 같은 꼴로 409 details.items를 만듦(12/1 Sales 합의)
const shortageItems = (order: MockSalesOrder): StockInsufficientDetails['items'] =>
    order.lines
        .filter((line) => stockOf(order, line.sku) < line.orderedQuantity)
        .map((line) => ({ sku: line.sku, requestedQuantity: line.orderedQuantity, availableQuantity: stockOf(order, line.sku) }))

// 상세 응답 — 저장한 칸은 서버 상세와 이름이 같아 그대로 펼치고(db.ts MockSalesOrder), 서버가 계산하는 칸(금액, 차이, 가용 재고)은 여기서 셈.
// 끝의 이름 칸은 백엔드 main에 아직 없는 '확인 대기'(신다솔 ⑬)지만 목은 채움(목록 줄의 지점, 요청자와 같은 방식)
function toDetail(order: MockSalesOrder): SalesOrderDetail {
    const requester = userOf(order.requestedBy)
    return {
        ...order,
        totalAmount: totalAmountOf(order),
        lines: order.lines.map((line) => ({
            ...line,
            differenceQuantity: line.receivedQuantity === null ? null : line.orderedQuantity - line.receivedQuantity, // 서버와 같은 부호(요청 - 도착)
            availableQuantity: stockOf(order, line.sku),
            lineAmount: lineAmountOf(line),
        })),
        fromWarehouseName: db.warehouses.find((w) => w.warehouseCode === order.fromWarehouseCode)?.name,
        requestedByName: requester?.name,
        requestedByPosition: requester?.position ?? null,
        approvedByName: userOf(order.approvedBy)?.name,
        shippedByName: userOf(order.shippedBy)?.name,
        receivedByName: userOf(order.receivedBy)?.name,
    }
}

// 정렬 비교 — 값이 없는 줄(희망일 없음 · 단위가 섞인 총 수량)은 방향과 상관없이 뒤로 보내는 걸 sort 쪽에서 먼저 함.
// 총 수량은 같은 단위끼리만 비교(공통 규칙 '총수량 정렬은 같은 단위끼리 비교') — 단위가 다르면 단위 이름 순으로 묶음(목 가정)
function compare(a: SalesOrderRow, b: SalesOrderRow, field: SalesOrderSortField) {
    if (field === 'totalQuantity') return a.totalQuantityUnit!.localeCompare(b.totalQuantityUnit!) || a.totalQuantity! - b.totalQuantity!
    if (field === 'totalAmount') return a.totalAmount - b.totalAmount
    return String(a[field]).localeCompare(String(b[field]))
}

const missing = (row: SalesOrderRow, field: SalesOrderSortField) =>
    (field === 'requestedDeliveryDate' && row.requestedDeliveryDate === null) || (field === 'totalQuantity' && row.totalQuantity === null)

// 목록마다 받는 정렬 값 — 서버(SalesOrderService)와 같게, 다른 값이면 400(화면이 목록 설정에서 잘못 고르면 목에서도 드러나게)
const HQ_SORTS: readonly SalesOrderSortField[] = ['requestedDate', 'totalQuantity', 'totalAmount']
const BRANCH_SORTS: readonly SalesOrderSortField[] = ['requestedDate', 'requestedDeliveryDate']

// 큰 값이 먼저, 빈 값(null)은 맨 뒤 — 서버 정렬 'DESC NULLS LAST'
function descNullsLast(a: string | null, b: string | null) {
    if (a === b) return 0
    if (a === null) return 1
    if (b === null) return -1
    return b.localeCompare(a)
}

// 대시보드 할 일(승인 대기, 출고 대기) 최신 7건. 기준일은 요청됨이면 요청일, 승인됨이면 승인일(시드는 승인일, 시각이 없어 null).
// 기준일 최신, 처리 시각 최신(시각 없는 시드는 뒤), 주문번호 오름차순(FR-SO-14, 서버 findLatestDashboardOrders)
function latestWaiting(status: 'REQUESTED' | 'APPROVED'): SalesOrderWaiting[] {
    return db.salesOrders
        .filter((o) => o.status === status)
        .map((order) => ({
            order,
            date: status === 'APPROVED' ? order.approvedDate : order.requestedDate,
            at: status === 'APPROVED' ? order.approvedAt : order.requestedAt,
        }))
        .sort((a, b) => descNullsLast(a.date, b.date) || descNullsLast(a.at, b.at) || a.order.soNumber.localeCompare(b.order.soNumber))
        .slice(0, DASHBOARD_LATEST)
        .map(({ order, date }) => ({
            soNumber: order.soNumber,
            orderType: 'SO',
            toWarehouseCode: order.toWarehouseCode,
            referenceDate: date,
            itemSummary: itemSummaryOf(order.lines),
        }))
}

export const salesOrdersHandlers = [
    // SO-API-03 위쪽 숫자 — 권한 범위의 요청일 최근 90일(오늘 포함 — 목 가정), 검색 · 필터 무관(D-09 · AC-13).
    // /api/sales-orders(목록)와 경로 끝이 달라 순서와 상관없음
    http.get(`${SALES_ORDERS}/summary`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const today = seoulNow().slice(0, 10)
        const from = addDays(today, -(SALES_ORDER_DEFAULT_DAYS - 1))
        const orders = ordersInScope(user).filter((o) => o.requestedDate >= from)
        const count = (status: SalesOrderStatus) => orders.filter((o) => o.status === status).length
        return ok({
            totalCount: orders.filter((o) => DEFAULT_STATUSES.includes(o.status)).length,
            requestedCount: count('REQUESTED'),
            approvedCount: count('APPROVED'),
            shippedCount: count('SHIPPED'),
            delayedCount: orders.filter((o) => isDelayed(o, today)).length,
        } satisfies SalesOrderSummary)
    }),

    // 판매 대시보드(FR-SO-14) — 본사 역할만(서버 SecurityConfiguration). 기간 제한 없음(위쪽 숫자의 90일과 다름).
    // 서버 SalesOrderRepository findDashboardCounts, findLatestDashboardOrders, findDelayedDashboardOrders와 같은 계산
    http.get(`${env.apiBaseUrl}/api/sales/dashboard`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isHq(user.role)) return accessDenied()
        const today = seoulNow().slice(0, 10)
        const count = (status: SalesOrderStatus) => db.salesOrders.filter((o) => o.status === status).length
        // 지연: 출고됨이고 희망일이 오늘보다 앞(희망일 없는 시드는 빠짐). 희망일 오래된 순, 같으면 주문번호 오름차순
        const delayed = db.salesOrders
            .flatMap((order) =>
                order.status === 'SHIPPED' && order.requestedDeliveryDate !== null && order.requestedDeliveryDate < today
                    ? [{ order, desired: order.requestedDeliveryDate }]
                    : [],
            )
            .sort((a, b) => a.desired.localeCompare(b.desired) || a.order.soNumber.localeCompare(b.order.soNumber))
        return ok({
            requestedCount: count('REQUESTED'),
            approvedCount: count('APPROVED'),
            requestedOrders: latestWaiting('REQUESTED'),
            approvedOrders: latestWaiting('APPROVED'),
            delayedOrders: delayed.map(({ order, desired }) => ({
                soNumber: order.soNumber,
                orderType: 'SO',
                toWarehouseCode: order.toWarehouseCode,
                requestedDeliveryDate: desired,
                itemSummary: itemSummaryOf(order.lines),
                delayDays: delayDaysOf(desired, today),
            })),
        } satisfies SalesDashboard)
    }),

    // SO-API-02 발주 목록 — 검색, 상태(여러 개), 지점(본사만), 기간, 지연 필터, 서버 정렬, 페이지.
    // 파라미터 이름과 400 details 키는 서버(SalesOrderController, 12/11 main). 지연은 서버에 아직 없는 '확인 대기'(신다솔 ⑭)라 목만 거름
    http.get(SALES_ORDERS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const today = seoulNow().slice(0, 10)

        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const sort = (q.get('sort') ?? 'requestedDate') as SalesOrderSortField // 기본 요청일 최신순(FR-SO-03, 04)
        const direction = q.get('direction') ?? 'desc'
        const keyword = q.get('keyword')?.trim().toLowerCase() ?? ''
        const statuses = q.getAll('statuses')
        // 지점 사용자는 서버가 이 값을 무시하고 자기 지점으로 거름(서버 main — 다른 지점을 지정해도 오류 없이 자기 지점만)
        const warehouseCode = user.tenancyType === 'HQ' ? q.get('warehouseCode') : null
        // 기간 — 둘 다 없으면 최근 90일(오늘 포함), 하나만 오면 빠진 쪽을 그 기준으로 채움(서버와 같음)
        const to = q.get('endDate') ?? today
        const from = q.get('startDate') ?? addDays(to, -(SALES_ORDER_DEFAULT_DAYS - 1))
        const delayed = q.get('delayed') === 'true'

        // 잘못된 값은 400(재고 목록과 같게). 화면은 걸러 보내 보통은 오지 않음
        const details: Record<string, string> = {}
        const allowedSorts = user.tenancyType === 'HQ' ? HQ_SORTS : BRANCH_SORTS
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (!allowedSorts.includes(sort)) details.sort = '이 목록에서 사용할 수 없는 정렬 기준입니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc 또는 desc여야 합니다.'
        if (keyword.length > 50) details.keyword = '50자 이하로 입력해 주세요.'
        if (!statuses.every((s) => (SALES_ORDER_STATUSES as readonly string[]).includes(s))) details.statuses = '알 수 없는 상태입니다.'
        if (!isDate(from)) details.startDate = '날짜 형식이 올바르지 않습니다.'
        if (!isDate(to)) details.endDate = '날짜 형식이 올바르지 않습니다.'
        else if (isDate(from) && from > to) details.startDate = '시작일은 종료일보다 늦을 수 없습니다.'
        else if (isDate(from) && to > addDays(from, SALES_ORDER_MAX_DAYS - 1)) {
            details.startDate = `기간은 ${SALES_ORDER_MAX_DAYS}일 이내로 선택해 주세요.`
        }
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const wanted = statuses.length > 0 ? statuses : DEFAULT_STATUSES
        const branchName = (code: string) => db.warehouses.find((w) => w.warehouseCode === code)?.name.toLowerCase() ?? ''
        const filtered = ordersInScope(user).filter((o) => {
            const day = o.requestedDate
            return (
                wanted.includes(o.status) &&
                (!warehouseCode || o.toWarehouseCode === warehouseCode) &&
                day >= from &&
                day <= to &&
                (!delayed || isDelayed(o, today)) &&
                (!keyword ||
                    o.soNumber.toLowerCase().includes(keyword) ||
                    o.lines.some((l) => l.itemName.toLowerCase().includes(keyword) || l.sku.toLowerCase().includes(keyword)) ||
                    (user.tenancyType === 'HQ' && branchName(o.toWarehouseCode).includes(keyword)))
            )
        })
        const rows = filtered.map((order) => toRow(order, user.tenancyType === 'HQ'))
        const sign = direction === 'desc' ? -1 : 1
        rows.sort((a, b) => {
            if (missing(a, sort) !== missing(b, sort)) return missing(a, sort) ? 1 : -1
            // 같은 값이면 주문번호 오름차순(공통 규칙 — 페이지를 넘겨도 행이 섞이지 않게)
            return (missing(a, sort) ? 0 : sign * compare(a, b, sort)) || a.soNumber.localeCompare(b.soNumber)
        })

        // 범위 밖 페이지는 빈 items + 전체 수(화면이 마지막 페이지로 다시 요청)
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),

    // SO-API-04 발주 상세 — 본사는 전사, 지점은 자기 지점(작성자와 상관없이 — FR-SO-05). 없는 번호와 다른 지점 주문은
    // 똑같이 404(있는지 숨김 — 12/9 API 명세). /summary는 위 핸들러가 먼저 받음(MSW는 배열 순서대로 맞춰 봄).
    // 오류 코드는 Sales 상세 명세 대기 — 가정(화면은 코드가 아니라 404로 나눔)
    http.get(`${SALES_ORDERS}/:soNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return fail(404, 'SO_NOT_FOUND', '발주 요청을 찾을 수 없습니다.')
        return ok(toDetail(order))
    }),

    // SO-API-01 지점 발주 제출 — 지점 역할만, 자기 지점(FR-SO-01). 검사는 서버 규칙 중 화면이 부딪힐 것만 흉내(최종 판단은 서버).
    // 오류 코드 · details 키(`lines[0].quantity`)는 Sales 상세 명세 대기 — 가정(handoff 7장 신다솔 ③)
    http.post(SALES_ORDERS, async ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        if (user.role !== 'BRANCH_MANAGER' && user.role !== 'BRANCH_STAFF') return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')

        // 본문이 JSON이 아니면 빈 객체로 — 아래 검사가 칸마다 400을 돌려줌
        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const { desiredArrivalDate, urgency = 'NORMAL', memo = null, lines } = body
        const details: Record<string, string> = {}

        // 품목 — 0줄은 제출 불가(AC-15), 줄마다 활성 SKU · 양의 정수 수량 · 중복 SKU 금지
        if (!Array.isArray(lines) || lines.length === 0) details.lines = '품목을 1개 이상 추가해 주세요.'
        else if (lines.length > MAX_LINES) details.lines = `품목은 ${MAX_LINES}개까지 요청할 수 있습니다.`
        else {
            const seen = new Set<string>()
            lines.forEach((line: { sku?: unknown; quantity?: unknown }, i) => {
                const item = db.items.find((it) => it.sku === line?.sku)
                if (!item || !item.active) details[`lines[${i}].sku`] = '요청할 수 없는 부품입니다.'
                else if (seen.has(item.sku)) details[`lines[${i}].sku`] = '같은 부품이 이미 있습니다.'
                if (item) seen.add(item.sku)
                if (!(Number.isSafeInteger(line?.quantity) && (line.quantity as number) > 0)) {
                    details[`lines[${i}].quantity`] = '1 이상의 정수로 입력해 주세요.'
                }
            })
        }

        // 도착 희망일 — 새 주문은 필수, 서울 기준 오늘 ~ 60일 뒤(문자열 비교: yyyy-MM-dd는 사전순 = 날짜순)
        const today = seoulNow().slice(0, 10)
        if (!isDate(desiredArrivalDate)) details.desiredArrivalDate = '도착 희망일을 선택해 주세요.'
        else if (desiredArrivalDate < today || desiredArrivalDate > addDays(today, MAX_DESIRED_DAYS)) {
            details.desiredArrivalDate = `오늘부터 ${MAX_DESIRED_DAYS}일 뒤까지 선택할 수 있습니다.`
        }

        // 긴급도는 빠지면 NORMAL(AC-15), 메모는 null 또는 500자 이하 문자열
        if (urgency !== 'NORMAL' && urgency !== 'URGENT') details.urgency = 'NORMAL 또는 URGENT여야 합니다.'
        if (memo !== null && !(typeof memo === 'string' && memo.length <= MAX_MEMO)) details.memo = `${MAX_MEMO}자 이하로 입력해 주세요.`

        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        // 수령 창고 = 로그인 소속 지점(지점 소속 코드 = 지점 창고 코드), 출고 창고 = 그 지점의 담당 본사 창고(FR-SO-08).
        // 수령 지점이나 담당 본사 창고가 비활성이면 거절(FR-SO-01). 모양과 문구는 Sales requireActiveSupplyWarehouse(808c2c7):
        // 400 VALIDATION_ERROR + details.warehouseCode(#118). SO-05에는 warehouseCode 칸이 없어 details 문구를 토스트로
        const branch = db.warehouses.find((w) => w.warehouseCode === user.tenancyCode)
        if (!branch?.supplyWarehouseCode) return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') // 목 시드가 깨졌을 때만
        if (!branch.active) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { warehouseCode: '활성 지점에서만 발주를 제출할 수 있습니다.' })
        }
        if (!db.warehouses.find((w) => w.warehouseCode === branch.supplyWarehouseCode)?.active) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { warehouseCode: '지점의 활성 담당 본사 창고를 확인해 주세요.' })
        }

        // 요청 본문 이름(desiredArrivalDate, memo, quantity)은 가정 그대로 받고, 저장은 서버 상세 이름으로(제출 API는 서버에 아직 없음)
        const order: MockSalesOrder = {
            soNumber: nextSoNumber(),
            fromWarehouseCode: branch.supplyWarehouseCode,
            toWarehouseCode: branch.warehouseCode,
            status: 'REQUESTED',
            urgency: urgency as MockSalesOrder['urgency'],
            requestedBy: user.employeeNumber,
            requestedDate: today,
            requestedAt: seoulDateTime(),
            requestedDeliveryDate: desiredArrivalDate as string,
            note: (memo as string | null) || null, // 빈 문자열도 메모 없음으로
            approvedBy: null,
            approvedDate: null,
            approvedAt: null,
            rejectionReasonCode: null,
            rejectionNote: null,
            canceledBy: null,
            canceledAt: null,
            shippedBy: null,
            shippedDate: null,
            shippedAt: null,
            receivedBy: null,
            receivedDate: null,
            receivedAt: null,
            arrivalDifferenceReasonCode: null,
            arrivalDifferenceNote: null,
            // 부품명 · 단위는 지금 값을 복사해 둠(거래 시점 값 보존 — FR-SO-02)
            lines: (lines as { sku: string; quantity: number }[]).map((line, i) => {
                const item = db.items.find((it) => it.sku === line.sku)!
                return {
                    lineNo: i + 1,
                    sku: item.sku,
                    itemName: item.name,
                    unit: item.unit,
                    unitPrice: item.unitPrice,
                    orderedQuantity: line.quantity,
                    receivedQuantity: null,
                }
            }),
        }
        db.salesOrders.push(order)
        return ok<CreateSalesOrderResult>({ soNumber: order.soNumber, status: 'REQUESTED' }, 201)
    }),
    // SO-API-05 본사 승인 — 관리 권한(ADMIN, HQ_MANAGER) + 요청됨(FR-SO-06). 승인 직전에 수령 지점과 담당 출고 창고가 활성인지 보고
    // (FR-SO-06 '창고 활성 조건을 충족하지 않으면 REQUESTED 유지'. WH-01로 요청 뒤에 창고가 비활성이 될 수 있어 흉내 냄, PR #98 리뷰.
    // 코드와 문구는 출고 목과 같은 400 WAREHOUSE_INACTIVE 가정), 출고 창고 재고를 다시 봐서 한 품목이라도
    // 모자라면 409 STOCK_INSUFFICIENT + details.items(12/1 Sales 합의). 순서는 출고 목과 같음: 상태 → 창고 활성 → 재고.
    // 승인은 재고를 바꾸지 않음(무예약 — D-18)
    http.post(`${SALES_ORDERS}/:soNumber/approve`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isHqManager(user.role)) return accessDenied()
        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return notFound()
        if (order.status !== 'REQUESTED') return statusConflict()
        const inactive = [order.fromWarehouseCode, order.toWarehouseCode].find(
            (code) => !db.warehouses.find((w) => w.warehouseCode === code)?.active,
        )
        if (inactive) return fail(400, 'WAREHOUSE_INACTIVE', '비활성 창고가 있어 승인할 수 없습니다.', { warehouseCode: inactive })
        const items = shortageItems(order)
        if (items.length > 0) {
            return fail(409, 'STOCK_INSUFFICIENT', '재고가 부족한 품목이 있어 승인할 수 없습니다.', { items } satisfies StockInsufficientDetails)
        }
        order.status = 'APPROVED'
        order.approvedBy = user.employeeNumber
        order.approvedDate = seoulNow().slice(0, 10)
        order.approvedAt = seoulDateTime()
        return actionResult(order)
    }),

    // SO-API-06 본사 거절 — 승인과 같은 권한과 상태. 사유 4가지 중 하나, 기타면 메모 필수, 메모 최대 500자(FR-SO-07).
    // details 키 = 요청 필드 이름(reasonCode, memo) — 화면이 칸 아래에 붙임
    http.post(`${SALES_ORDERS}/:soNumber/reject`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isHqManager(user.role)) return accessDenied()

        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const { reasonCode, memo = null } = body
        const details: Record<string, string> = {}
        const isReason = (SALES_ORDER_REJECT_REASONS as readonly unknown[]).includes(reasonCode)
        if (!isReason) details.reasonCode = '거절 사유를 선택해 주세요.'
        if (memo !== null && !(typeof memo === 'string' && memo.length <= MAX_MEMO)) details.memo = `${MAX_MEMO}자 이하로 입력해 주세요.`
        else if (reasonCode === 'OTHER' && !(typeof memo === 'string' && memo.trim())) details.memo = '사유가 기타이면 메모를 입력해 주세요.'
        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return notFound()
        if (order.status !== 'REQUESTED') return statusConflict()
        order.status = 'REJECTED'
        order.rejectionReasonCode = reasonCode as SalesOrderRejectReason
        order.rejectionNote = (memo as string | null) || null
        return actionResult(order)
    }),

    // SO-API-09 승인 뒤 출고 전 취소 — 지점 역할만(본사 취소 없음), 승인됨만, 사유 없음, 재고 변화 없음(FR-SO-11, AC-16).
    // 지점장은 자기 지점 전체, 지점 직원은 본인 작성 건. 다른 지점 주문은 조회와 같이 404(있는지 숨김).
    // 취소한 사람과 시각을 기록(서버 main 상세에 canceledBy, canceledAt이 있음, 화면 표시는 따로 이슈)
    http.post(`${SALES_ORDERS}/:soNumber/cancel`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (user.tenancyType !== 'BRANCH') return accessDenied()
        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return notFound()
        if (order.status !== 'APPROVED') return statusConflict()
        if (user.role !== 'BRANCH_MANAGER' && order.requestedBy !== user.employeeNumber) {
            return fail(403, 'AUTH_ACCESS_DENIED', '본인이 작성한 발주 요청만 취소할 수 있습니다.')
        }
        order.status = 'CANCELED'
        order.canceledBy = user.employeeNumber
        order.canceledAt = seoulDateTime()
        return actionResult(order)
    }),

    // SO-API-07 본사 전량 출고 — 본사 역할 전체(ADMIN, HQ_MANAGER, HQ_STAFF — 승인과 달리 HQ_STAFF도) + 승인됨(FR-SO-09). 본문은 출고일 하나
    // (가정 { shippedDate }, handoff 7장 신다솔 ⑦): 필수, 서울 기준 오늘 또는 지난 날짜, 하한 없음(명세에 없음 — ⑧).
    // 출고 창고와 수령 지점이 활성인지 보고(FR-SO-09. 코드는 내부 IV-API-01의 400 WAREHOUSE_INACTIVE를 빌린 가정 — ⑩),
    // 모든 줄의 출고 창고 현재고를 먼저 검사해 하나라도 모자라면 아무것도 바꾸지 않고 409(FR-IF-02 전체 거부).
    // 통과하면 줄마다 출고 창고 재고를 빼고 version을 올리고(출고 전에 연 IV-02 조정이 409로 알게 — FR-AD-04) 이동 기록(출고, 음수)을 남김.
    // 지점 재고는 도착 확인 때(AC-17). 이동 기록에는 사유 SO_SHIPMENT와 출처 SO 번호를 남김(변동 후 수량은 IV-03 응답 항목에 없어 남기지 않음, FR-MV-03)
    http.post(`${SALES_ORDERS}/:soNumber/ship`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isHq(user.role)) return accessDenied()

        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const { shippedDate } = body
        if (!isDate(shippedDate)) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { shippedDate: '출고일을 선택해 주세요.' })
        if (shippedDate > seoulNow().slice(0, 10)) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { shippedDate: '출고일은 오늘 또는 지난 날짜여야 합니다.' })
        }

        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return notFound()
        if (order.status !== 'APPROVED') return statusConflict()
        const inactive = [order.fromWarehouseCode, order.toWarehouseCode].find(
            (code) => !db.warehouses.find((w) => w.warehouseCode === code)?.active,
        )
        if (inactive) return fail(400, 'WAREHOUSE_INACTIVE', '비활성 창고가 있어 출고할 수 없습니다.', { warehouseCode: inactive })
        const items = shortageItems(order)
        if (items.length > 0) {
            return fail(409, 'STOCK_INSUFFICIENT', '재고가 부족한 품목이 있어 출고할 수 없습니다.', { items } satisfies StockInsufficientDetails)
        }

        const movedAt = seoulOffsetDateTime()
        for (const line of order.lines) {
            // 위 검사를 통과했으면 행이 있음 — 행이 없으면 현재고 0이라 수량 1 이상인 줄은 부족으로 걸림
            const stock = db.stocks.find((s) => s.warehouseCode === order.fromWarehouseCode && s.sku === line.sku)!
            stock.currentQuantity -= line.orderedQuantity
            stock.version += 1
            db.movements.push({
                sku: line.sku,
                warehouseCode: order.fromWarehouseCode,
                type: 'OUTBOUND',
                quantity: -line.orderedQuantity,
                reason: 'SO_SHIPMENT',
                sourceType: 'SO',
                sourceNo: order.soNumber,
                actorEmployeeNo: user.employeeNumber,
                actorName: user.name,
                movedAt,
            })
        }
        order.status = 'SHIPPED'
        order.shippedDate = shippedDate
        order.shippedBy = user.employeeNumber
        order.shippedAt = seoulDateTime()
        return actionResult(order)
    }),

    // SO-API-08 지점 도착 확인 — 자기 지점의 지점 역할(지점장, 직원 모두, 작성자 조건 없음) + 출고됨, 주문당 한 번(FR-SO-10).
    // 본문은 가정 { receivedDate, arrivalDifferenceReasonCode, arrivalDifferenceNote, lines: [{ lineNo, receivedQuantity }] }(handoff 7장 신다솔 ⑱).
    // 순서: 본문 읽기 → 주문(범위 밖 404, 출고됨이 아니면 409 — 이미 도착완료면 여기서 막혀 두 번 더해지지 않음, FR-SO-12) → 본문 칸을
    // 한꺼번에 검사해 400 details → 받는 창고가 활성인지(FR-IF-02, 출고와 같은 400 WAREHOUSE_INACTIVE 가정) → 반영.
    // 본문을 맨 먼저 읽는 이유: 상태 검사와 반영 사이에 await가 없어야, 겹쳐 온 두 요청이 둘 다 출고됨을 보고 재고를 두 번 더하지 않음
    // (출고, 거절 목과 같은 순서, PR #76 리뷰).
    // 반영: 0보다 큰 줄만 지점 재고에 더하고 version을 올리고 이동 기록(입고, 양수)을 남김. 0인 줄은 재고와 이력을 건너뛰고, 전부 0이면
    // 재고 변화 없이 도착완료(FR-IF-02, AC-18). 지점에 그 부품 행이 없으면 새로 만듦(적용 안전재고는 부품 기본값 — AC-10).
    // 같은 본문 재전송에 처음 결과를 돌려주는 것(COM-06)은 흉내 내지 않음(출고 목과 같음, 재전송은 409)
    http.post(`${SALES_ORDERS}/:soNumber/arrive`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isBranch(user.role)) return accessDenied()

        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return notFound()
        if (order.status !== 'SHIPPED') return statusConflict()

        const { receivedDate, lines } = body
        const reason = body.arrivalDifferenceReasonCode ?? null
        const note = body.arrivalDifferenceNote ?? null
        const details: Record<string, string> = {}

        // 도착일 — 필수, 실제 출고일부터 서울 기준 오늘까지(문자열 비교: yyyy-MM-dd는 사전순 = 날짜순)
        const date = isDate(receivedDate) ? receivedDate : null
        if (date === null) details.receivedDate = '도착일을 선택해 주세요.'
        else if ((order.shippedDate !== null && date < order.shippedDate) || date > seoulNow().slice(0, 10)) {
            details.receivedDate = '도착일은 출고일부터 오늘까지여야 합니다.'
        }

        // 줄 — 주문의 모든 줄을 한 번씩, 도착량은 0 이상 출고량 이하의 정수(AC-17)
        const received = new Map<number, number>()
        if (!Array.isArray(lines) || lines.length !== order.lines.length) details.lines = '모든 품목의 도착 수량을 보내 주세요.'
        else {
            const seen = new Set<number>()
            lines.forEach((line: { lineNo?: unknown; receivedQuantity?: unknown }, i) => {
                const target = order.lines.find((l) => l.lineNo === line?.lineNo)
                if (!target || seen.has(target.lineNo)) {
                    details[`lines[${i}].lineNo`] = '주문에 없는 품목이거나 같은 품목이 두 번 있습니다.'
                    return
                }
                seen.add(target.lineNo)
                const quantity = line.receivedQuantity
                if (Number.isSafeInteger(quantity) && (quantity as number) >= 0 && (quantity as number) <= target.orderedQuantity) {
                    received.set(target.lineNo, quantity as number)
                } else details[`lines[${i}].receivedQuantity`] = `0부터 출고 수량(${target.orderedQuantity})까지의 정수로 입력해 주세요.`
            })
        }

        // 사유와 메모 — 차이가 있는 줄이 하나라도 있으면 사유 필수, 기타면 메모 필수, 메모 500자 이하(FR-SO-10, AC-17).
        // 차이가 없으면 보낸 사유와 메모는 저장하지 않음(목 가정 — 서버가 거부할지 무시할지는 신다솔 ⑲)
        const hasDifference = order.lines.some((l) => received.has(l.lineNo) && received.get(l.lineNo) !== l.orderedQuantity)
        if (reason !== null && !isDifferenceReason(reason)) details.arrivalDifferenceReasonCode = '차이 사유를 다시 골라 주세요.'
        else if (hasDifference && reason === null) details.arrivalDifferenceReasonCode = '차이가 있어 사유를 골라 주세요.'
        if (note !== null && !(typeof note === 'string' && note.length <= MAX_MEMO)) {
            details.arrivalDifferenceNote = `${MAX_MEMO}자 이하로 입력해 주세요.`
        } else if (hasDifference && reason === 'OTHER' && (note === null || note.trim() === '')) {
            details.arrivalDifferenceNote = '기타를 고르면 메모를 적어 주세요.'
        }

        if (Object.keys(details).length > 0 || date === null) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        if (!db.warehouses.find((w) => w.warehouseCode === order.toWarehouseCode)?.active) {
            return fail(400, 'WAREHOUSE_INACTIVE', '비활성 창고가 있어 도착 확인할 수 없습니다.', { warehouseCode: order.toWarehouseCode })
        }

        const movedAt = seoulOffsetDateTime()
        for (const line of order.lines) {
            const quantity = received.get(line.lineNo) ?? 0 // 위 검사를 통과했으면 모든 줄이 있음
            line.receivedQuantity = quantity
            if (quantity === 0) continue
            let stock = db.stocks.find((s) => s.warehouseCode === order.toWarehouseCode && s.sku === line.sku)
            if (!stock) {
                stock = { sku: line.sku, warehouseCode: order.toWarehouseCode, currentQuantity: 0, safetyStock: null, location: null, lastAdjustedAt: null, version: 0 }
                db.stocks.push(stock)
            }
            stock.currentQuantity += quantity
            stock.version += 1
            db.movements.push({
                sku: line.sku,
                warehouseCode: order.toWarehouseCode,
                type: 'INBOUND',
                quantity,
                reason: 'SO_ARRIVAL',
                sourceType: 'SO',
                sourceNo: order.soNumber,
                actorEmployeeNo: user.employeeNumber,
                actorName: user.name,
                movedAt,
            })
        }
        order.status = 'RECEIVED'
        order.receivedDate = date
        order.receivedBy = user.employeeNumber
        order.receivedAt = seoulDateTime()
        order.arrivalDifferenceReasonCode = hasDifference && isDifferenceReason(reason) ? reason : null
        order.arrivalDifferenceNote = hasDifference && typeof note === 'string' && note.trim() !== '' ? note : null
        return actionResult(order)
    }),
]
