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
const MAX_LINES = 100 // 품목 최대 100줄
const MAX_MEMO = 500 // 메모 최대 500자(거절, 도착 차이 메모도 같음)
const MAX_DESIRED_DAYS = 60 // 도착 희망일은 오늘부터 60일 뒤까지
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기
const DEFAULT_STATUSES: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED', 'RECEIVED'] // 기본은 거절, 취소 제외
const OPEN_STATUSES: readonly SalesOrderStatus[] = ['REQUESTED', 'APPROVED', 'SHIPPED'] // 지연을 세는 상태(진행 중)
const DASHBOARD_LATEST = 7 // 대시보드 할 일은 상태별 최신 7건

// yyyy-MM-dd에 날짜를 더함. UTC 자정으로 계산해 시간대와 상관없이 날짜만 옮김
function addDays(date: string, days: number) {
    const d = new Date(`${date}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + days)
    return d.toISOString().slice(0, 10)
}

// 모양과 실제 있는 날짜를 함께 봄. 13월은 NaN이라 먼저 걸러야 addDays가 RangeError를 안 던짐
// 2월 30일은 3월 2일로 넘어가 값이 달라져 걸림
function isDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
    return !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) && addDays(value, 0) === value
}

// 다음 SO 번호: 가장 큰 일련번호 + 1, 연도는 서울 기준 올해
function nextSoNumber() {
    const max = Math.max(0, ...db.salesOrders.map((o) => Number(o.soNumber.split('-')[2])))
    return `SO-${seoulNow().slice(0, 4)}-${String(max + 1).padStart(4, '0')}`
}

// 보호 API 공통(Gateway 흉내): 로그인, PENDING 검사
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    return { user }
}

// 본사는 전사, 지점은 자기 지점 발주(작성자와 상관없이)
const ordersInScope = (user: MockUser) =>
    user.tenancyType === 'BRANCH' ? db.salesOrders.filter((o) => o.toWarehouseCode === user.tenancyCode) : db.salesOrders

// 처리 요청 공통 오류. 화면은 코드로 나누지 않고 서버 문구 토스트와 재조회만 함
const accessDenied = () => fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')
// 오류 코드는 서버와 같음
const notFound = () => fail(404, 'SO_NOT_FOUND', '발주 요청을 찾을 수 없습니다.')
const statusConflict = () => fail(409, 'SO_STATUS_CONFLICT', '이미 처리된 발주 요청입니다. 바뀐 상태를 확인해 주세요.')
const isHqManager = (role: Role) => (HQ_MANAGERS as readonly Role[]).includes(role)
const isHq = (role: Role) => (HQ as readonly Role[]).includes(role)
const isBranch = (role: Role) => (BRANCH as readonly Role[]).includes(role)
const isDifferenceReason = (value: unknown): value is SalesOrderDifferenceReason =>
    (SALES_ORDER_DIFFERENCE_REASONS as readonly unknown[]).includes(value)
const actionResult = (order: MockSalesOrder) => ok<SalesOrderActionResult>({ soNumber: order.soNumber, status: order.status })

// 지연: 희망일이 오늘보다 앞선 진행 중 주문. 희망일이 없는 시드는 빠짐
const isDelayed = (order: MockSalesOrder, today: string) =>
    OPEN_STATUSES.includes(order.status) && order.requestedDeliveryDate !== null && order.requestedDeliveryDate < today

const lineAmountOf = (line: MockSalesOrder['lines'][number]) => line.unitPrice * line.orderedQuantity
const totalAmountOf = (order: MockSalesOrder) => order.lines.reduce((sum, line) => sum + lineAmountOf(line), 0)

// 요청자 이름과 역할은 서버처럼 본사 조회만. 서버 시드 주문은 둘 다 null이지만 목은 시드에도 채움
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

// 사번이 없으면(시드에 없는 처리 정보) undefined
const userOf = (employeeNumber: string | null) => (employeeNumber ? db.users.find((u) => u.employeeNumber === employeeNumber) : undefined)

// 가용 재고 = 출고 창고 현재고(예약 없음). 서버는 아직 늘 null이지만 목은 숫자를 줘서 부족 표시를 확인함
const stockOf = (order: MockSalesOrder, sku: string) =>
    db.stocks.find((s) => s.warehouseCode === order.fromWarehouseCode && s.sku === sku)?.currentQuantity ?? 0

// 재고가 모자란 줄. 승인과 출고가 같은 꼴로 409 details.items를 만듦
const shortageItems = (order: MockSalesOrder): StockInsufficientDetails['items'] =>
    order.lines
        .filter((line) => stockOf(order, line.sku) < line.orderedQuantity)
        .map((line) => ({ sku: line.sku, requestedQuantity: line.orderedQuantity, availableQuantity: stockOf(order, line.sku) }))

// 저장한 칸은 그대로 펼치고 서버가 계산하는 칸(금액, 차이, 가용 재고)만 셈
// TODO: 서버 확정 전 가정(끝의 이름 칸은 서버에 아직 없지만 목은 채움)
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

// 값이 없는 줄은 sort 쪽에서 방향과 상관없이 먼저 뒤로 보냄
// 총 수량은 같은 단위끼리만 비교하고, 단위가 다르면 단위 이름 순으로 묶음(목 가정)
function compare(a: SalesOrderRow, b: SalesOrderRow, field: SalesOrderSortField) {
    if (field === 'totalQuantity') return a.totalQuantityUnit!.localeCompare(b.totalQuantityUnit!) || a.totalQuantity! - b.totalQuantity!
    if (field === 'totalAmount') return a.totalAmount - b.totalAmount
    return String(a[field]).localeCompare(String(b[field]))
}

const missing = (row: SalesOrderRow, field: SalesOrderSortField) =>
    (field === 'requestedDeliveryDate' && row.requestedDeliveryDate === null) || (field === 'totalQuantity' && row.totalQuantity === null)

// 목록마다 받는 정렬 값(서버와 같음). 다른 값이면 400이라 화면이 잘못 골라도 목에서 드러남
const HQ_SORTS: readonly SalesOrderSortField[] = ['requestedDate', 'totalQuantity', 'totalAmount']
const BRANCH_SORTS: readonly SalesOrderSortField[] = ['requestedDate', 'requestedDeliveryDate']

// 큰 값이 먼저, null은 맨 뒤(서버 DESC NULLS LAST)
function descNullsLast(a: string | null, b: string | null) {
    if (a === b) return 0
    if (a === null) return 1
    if (b === null) return -1
    return b.localeCompare(a)
}

// 대시보드 할 일 최신 7건. 기준일은 요청됨이면 요청일, 승인됨이면 승인일
// 기준일, 처리 시각 최신순(없는 값은 뒤), 같으면 주문번호 오름차순(서버와 같음)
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
    // 위쪽 숫자: 권한 범위의 최근 90일 요청분(오늘 포함은 목 가정), 검색과 필터 무관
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

    // 판매 대시보드(본사만): 기간 제한 없음(위쪽 숫자의 90일과 다름)
    http.get(`${env.apiBaseUrl}/api/sales/dashboard`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!isHq(user.role)) return accessDenied()
        const today = seoulNow().slice(0, 10)
        const count = (status: SalesOrderStatus) => db.salesOrders.filter((o) => o.status === status).length
        // 지연: 출고됨이고 희망일이 오늘보다 앞. 희망일 오래된 순, 같으면 주문번호 순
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

    // 발주 목록. 파라미터와 400 details 키는 서버와 같음
    // TODO: 서버 확정 전 가정(delayed 파라미터, 지금은 목만 거름)
    http.get(SALES_ORDERS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const today = seoulNow().slice(0, 10)

        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const sort = (q.get('sort') ?? 'requestedDate') as SalesOrderSortField // 기본 요청일 최신순
        const direction = q.get('direction') ?? 'desc'
        const keyword = q.get('keyword')?.trim().toLowerCase() ?? ''
        const statuses = q.getAll('statuses')
        // 지점 사용자는 서버가 이 값을 무시하고 자기 지점으로 거름(오류 없음)
        const warehouseCode = user.tenancyType === 'HQ' ? q.get('warehouseCode') : null
        // 기간: 둘 다 없으면 최근 90일, 하나만 오면 빠진 쪽을 그 기준으로 채움(서버와 같음)
        const to = q.get('endDate') ?? today
        const from = q.get('startDate') ?? addDays(to, -(SALES_ORDER_DEFAULT_DAYS - 1))
        const delayed = q.get('delayed') === 'true'

        // 잘못된 값은 400. 화면은 걸러 보내 보통은 오지 않음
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
            // 같은 값이면 주문번호 오름차순(페이지를 넘겨도 행이 섞이지 않게)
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

    // 발주 상세. 없는 번호와 다른 지점 주문은 똑같이 404(있는지 숨김). /summary는 위 핸들러가 먼저 받음
    http.get(`${SALES_ORDERS}/:soNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = ordersInScope(user).find((o) => o.soNumber === params.soNumber)
        if (!order) return fail(404, 'SO_NOT_FOUND', '발주 요청을 찾을 수 없습니다.')
        return ok(toDetail(order))
    }),

    // 지점 발주 제출(지점 역할만). 서버 검사 중 화면이 부딪힐 것만 흉내 냄
    // TODO: 서버 확정 전 가정(오류 코드, details 키)
    http.post(SALES_ORDERS, async ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        if (user.role !== 'BRANCH_MANAGER' && user.role !== 'BRANCH_STAFF') return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.')

        // 본문이 JSON이 아니면 빈 객체로 봐서 아래 검사가 칸마다 400을 줌
        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const { desiredArrivalDate, urgency = 'NORMAL', memo = null, lines } = body
        const details: Record<string, string> = {}

        // 품목: 0줄은 제출 불가, 줄마다 활성 SKU, 양의 정수 수량, 중복 금지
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

        // 도착 희망일: 필수, 오늘부터 60일 뒤까지(yyyy-MM-dd는 글자 순이 날짜 순)
        const today = seoulNow().slice(0, 10)
        if (!isDate(desiredArrivalDate)) details.desiredArrivalDate = '도착 희망일을 선택해 주세요.'
        else if (desiredArrivalDate < today || desiredArrivalDate > addDays(today, MAX_DESIRED_DAYS)) {
            details.desiredArrivalDate = `오늘부터 ${MAX_DESIRED_DAYS}일 뒤까지 선택할 수 있습니다.`
        }

        // 긴급도는 빠지면 NORMAL
        if (urgency !== 'NORMAL' && urgency !== 'URGENT') details.urgency = 'NORMAL 또는 URGENT여야 합니다.'
        if (memo !== null && !(typeof memo === 'string' && memo.length <= MAX_MEMO)) details.memo = `${MAX_MEMO}자 이하로 입력해 주세요.`

        if (Object.keys(details).length > 0) return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

        // 수령 창고는 소속 지점, 출고 창고는 그 지점의 담당 본사 창고. 둘 중 비활성이 있으면 거절(서버와 같음)
        const branch = db.warehouses.find((w) => w.warehouseCode === user.tenancyCode)
        if (!branch?.supplyWarehouseCode) return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') // 목 시드가 깨졌을 때만
        if (!branch.active) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { warehouseCode: '활성 지점에서만 발주를 제출할 수 있습니다.' })
        }
        if (!db.warehouses.find((w) => w.warehouseCode === branch.supplyWarehouseCode)?.active) {
            return fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', { warehouseCode: '지점의 활성 담당 본사 창고를 확인해 주세요.' })
        }

        // 본문은 가정한 이름으로 받고 저장은 서버 상세 이름으로(제출 API는 서버에 아직 없음)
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
            // 부품명, 단위, 단가는 지금 값을 복사해 둠(거래 시점 값 보존)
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
    // 본사 승인(ADMIN, HQ_MANAGER, 요청됨만). 순서: 상태 → 창고 활성 → 재고. 승인은 재고를 바꾸지 않음
    // 요청 뒤에 창고가 비활성이 될 수 있어 승인 때 다시 봄(코드와 문구는 목 가정)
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

    // 본사 거절: 승인과 같은 권한과 상태. 기타 사유면 메모 필수
    // details 키는 요청 필드 이름이라 화면이 칸 아래에 그대로 붙임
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

    // 취소: 지점 역할만, 승인됨에서만, 재고 변화 없음. 지점장은 자기 지점 전체, 직원은 본인 작성 건만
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

    // 본사 전량 출고(HQ_STAFF도 가능, 승인됨만). 재고가 한 줄이라도 모자라면 아무것도 바꾸지 않고 409
    // 출고 창고 재고를 빼며 version을 올려 출고 전에 연 재고 조정이 409로 알게 함. 지점 재고는 도착 때 더함
    // TODO: 서버 확정 전 가정(본문 shippedDate, WAREHOUSE_INACTIVE 코드)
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
            // 위 재고 검사를 통과했으면 행이 있음(없으면 부족으로 걸림)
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

    // 지점 도착 확인(출고됨만). 0보다 큰 줄만 지점 재고에 더함. 같은 본문 재전송은 흉내 내지 않음(409)
    // 본문을 먼저 읽어 상태 검사와 반영 사이에 await가 없게 함(겹친 두 요청이 재고를 두 번 더하지 않게)
    // TODO: 서버 확정 전 가정(본문 모양)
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

        // 도착일: 필수, 출고일부터 오늘까지
        const date = isDate(receivedDate) ? receivedDate : null
        if (date === null) details.receivedDate = '도착일을 선택해 주세요.'
        else if ((order.shippedDate !== null && date < order.shippedDate) || date > seoulNow().slice(0, 10)) {
            details.receivedDate = '도착일은 출고일부터 오늘까지여야 합니다.'
        }

        // 줄: 주문의 모든 줄을 한 번씩, 도착량은 0부터 출고량까지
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

        // 차이가 있으면 사유 필수, 기타면 메모 필수. 차이가 없으면 보낸 사유와 메모는 저장하지 않음
        // TODO: 서버 확정 전 가정(차이 없을 때 보낸 사유를 거부할지 무시할지)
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
