import { http } from 'msw/http'
import {
    PURCHASE_ORDER_DEFAULT_DAYS,
    PURCHASE_ORDER_MAX_DAYS,
    PURCHASE_ORDER_SORT_FIELDS,
    PURCHASE_ORDER_STATUSES,
    type PurchaseOrderActionResult,
    type PurchaseOrderDetail,
    type PurchaseOrderRow,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
    type PurchaseOrderSummary,
} from '@/shared/api'
import { env } from '@/shared/config'
import { addDays, HQ, HQ_MANAGERS, isValidDate, seoulToday, type Role } from '@/shared/lib'
import { currentUser, db, seoulDateTime, seoulNow, type MockPurchaseOrder } from '../db'
import { fail, ok, unauthorized } from '../respond'

const PURCHASE_ORDERS = `${env.apiBaseUrl}/api/purchase-orders`
const PAGE_SIZES = ['10', '20', '50'] // 서버 PurchaseOrderListRequest와 같음
const DEFAULT_STATUSES: readonly PurchaseOrderStatus[] = ['DRAFT', 'CONFIRMED', 'RECEIVED'] // 상태를 안 보내면 취소 제외(서버와 같음)
const MAX_EXPECTED_DAYS = 365 // 도착 예정일은 오늘부터 1년 안(FR-PO-06). '1년'을 365일로 본 건 목 가정

// 보호 API 공통 앞부분(Gateway 흉내): 로그인, 비밀번호 변경 필요, 본사 역할만(구매는 HQ 세 역할, 설계 2장 라우트 표).
// 백엔드 main 컨트롤러에는 역할 검사가 없어, 지점 사용자를 어디서 막는지(Gateway인지 서비스인지)는 상세 명세 대기. 목은 403
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (!(HQ as readonly Role[]).includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') }
    return { user }
}

// 지연: 확정이고 도착 예정일이 서울 오늘보다 앞섬(서버 목록의 delayed와 같은 계산, 오늘이면 아님 AC-13)
const isDelayed = (order: MockPurchaseOrder, today: string) =>
    order.status === 'CONFIRMED' && order.expectedArrivalDate !== null && order.expectedArrivalDate < today

// 금액 = 단가 x 주문 수량(서버 lineAmount, totalAmount와 같은 계산)
const lineAmountOf = (line: MockPurchaseOrder['lines'][number]) => line.unitPrice * line.orderedQuantity
const totalAmountOf = (order: MockPurchaseOrder) => order.lines.reduce((sum, line) => sum + lineAmountOf(line), 0)

// 등록일(yyyy-MM-dd). 등록 일시가 없는 주문(실제 서버의 시드 주문)은 기간에 걸리지 않는다고 봄(서버 쿼리를 못 봐서 목 가정)
const createdDateOf = (order: MockPurchaseOrder) => order.createdAt?.slice(0, 10) ?? null

// 목록 줄: 서버 PurchaseOrderListItemResponse 모양
function toRow(order: MockPurchaseOrder, today: string): PurchaseOrderRow {
    const units = new Set(order.lines.map((l) => l.unit))
    const single = units.size === 1
    return {
        poNumber: order.poNumber,
        vendorCode: order.vendorCode,
        vendorName: order.vendorName,
        createdAt: order.createdAt,
        expectedArrivalDate: order.expectedArrivalDate,
        lineCount: order.lines.length,
        totalQuantity: single ? order.lines.reduce((sum, l) => sum + l.orderedQuantity, 0) : null,
        totalQuantityUnit: single ? [...units][0] : null,
        totalAmount: totalAmountOf(order),
        status: order.status,
        delayed: isDelayed(order, today),
    }
}

// 상세 응답: 저장한 칸은 서버 상세와 이름이 같아 그대로 펼치고(db.ts MockPurchaseOrder), 금액만 여기서 셈
function toDetail(order: MockPurchaseOrder): PurchaseOrderDetail {
    return {
        ...order,
        totalAmount: totalAmountOf(order),
        lines: order.lines.map((line) => ({ ...line, lineAmount: lineAmountOf(line) })),
    }
}

// 정렬 비교. 값이 없는 줄(예정일 없는 임시저장, 등록 일시 없는 주문)은 방향과 상관없이 뒤로 보내는 걸 sort 쪽에서 먼저 함
// (서버의 null 위치는 상세 명세 대기, 발주 목과 같은 가정)
function compare(a: PurchaseOrderRow, b: PurchaseOrderRow, field: PurchaseOrderSortField) {
    if (field === 'totalAmount') return a.totalAmount - b.totalAmount
    return String(a[field]).localeCompare(String(b[field]))
}

const missing = (row: PurchaseOrderRow, field: PurchaseOrderSortField) => field !== 'totalAmount' && row[field] === null

const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)

// 처리 요청(확정, 취소, 입고) 공통. 서버에 아직 없어 오류 코드와 문구는 목 가정(설계 7장 ⑤). 화면은 코드로 나누지 않고
// 서버 문구 토스트 + 재조회만 해서(12/2) 이름이 달라도 화면은 그대로
const notFound = () => fail(404, 'PO_NOT_FOUND', '구매 주문을 찾을 수 없습니다.')
const statusConflict = () => fail(409, 'PO_STATUS_CONFLICT', '이미 처리된 구매 주문입니다. 바뀐 상태를 확인해 주세요.')
const actionResult = (order: MockPurchaseOrder) => ok<PurchaseOrderActionResult>({ poNumber: order.poNumber, status: order.status })

// 확정 조건(FR-PO-06, 화면 명세 PO-02 오류 처리): 품목 1줄 이상, 도착 예정일이 오늘부터 1년 안, 모든 품목이 활성.
// 어긋나면 400 + 칸별 details(키는 작성 요청과 같은 이름). 맨 위 문구에도 이유를 넣음: PO-03과 목록은 칸이 없어 토스트에
// message만 보여서. 서버도 이렇게 주는지는 확인 대기(handoff 7장 신다솔)
function confirmProblem(order: MockPurchaseOrder, today: string) {
    if (order.lines.length === 0) return { message: '품목이 없어 확정할 수 없습니다.', details: { lines: '품목을 1개 이상 추가해 주세요.' } }
    const expected = order.expectedArrivalDate
    if (expected === null) {
        return {
            message: '도착 예정일이 없어 확정할 수 없습니다. 주문을 수정해 예정일을 넣어 주세요.',
            details: { expectedArrivalDate: '확정하려면 도착 예정일을 입력해 주세요.' },
        }
    }
    if (expected < today || expected > addDays(today, MAX_EXPECTED_DAYS)) {
        return {
            message: '도착 예정일이 오늘부터 1년 안이 아니라 확정할 수 없습니다. 주문을 수정해 예정일을 다시 골라 주세요.',
            details: { expectedArrivalDate: '도착 예정일은 오늘부터 1년 안이어야 합니다.' },
        }
    }
    const inactive: Record<string, string> = {}
    order.lines.forEach((line, i) => {
        if (!db.items.find((item) => item.sku === line.sku)?.active) inactive[`lines[${i}].sku`] = '활성 부품만 주문할 수 있습니다.'
    })
    if (Object.keys(inactive).length > 0) return { message: '비활성 부품이 있어 확정할 수 없습니다. 주문을 수정해 빼 주세요.', details: inactive }
    return null
}

export const purchaseOrdersHandlers = [
    // 위쪽 숫자: 등록일 최근 기간(종료일 90일 전부터 오늘까지, 서버와 같음), 검색과 필터 무관(D-09, AC-13).
    // /api/purchase-orders/:poNumber(상세)보다 먼저 둬야 'summary'를 주문번호로 받지 않음(MSW는 배열 순서대로 맞춰 봄)
    http.get(`${PURCHASE_ORDERS}/summary`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const today = seoulToday()
        const from = addDays(today, -(PURCHASE_ORDER_DEFAULT_DAYS - 1))
        const orders = db.purchaseOrders.filter((o) => {
            const day = createdDateOf(o)
            return day !== null && day >= from && day <= today
        })
        const count = (status: PurchaseOrderStatus) => orders.filter((o) => o.status === status).length
        return ok({
            totalCount: orders.filter((o) => o.status !== 'CANCELED').length,
            draftCount: count('DRAFT'),
            confirmedCount: count('CONFIRMED'),
            delayedCount: orders.filter((o) => isDelayed(o, today)).length,
        } satisfies PurchaseOrderSummary)
    }),

    // 목록: 검색, 상태(여러 개), 공급사, 등록일 기간, 지연 필터, 서버 정렬, 페이지.
    // 파라미터 이름과 400 문구는 서버(PurchaseOrderListRequest, PurchaseOrderService, 12/11 main). 지연은 서버에 없는 파라미터라 목만 거름
    http.get(PURCHASE_ORDERS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const today = seoulToday()

        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const sort = (q.get('sort') ?? 'createdAt') as PurchaseOrderSortField
        const direction = q.get('direction') ?? 'desc'
        const keyword = q.get('keyword')?.trim().toLowerCase() ?? ''
        const statuses = q.getAll('statuses')
        const vendorCode = q.get('vendorCode')
        const startDate = q.get('startDate')
        const endDate = q.get('endDate')
        const delayed = q.get('delayed') === 'true'

        // 값 검사. 상태와 날짜 형식 문구는 서버가 Spring 기본 처리라 목 가정. 화면은 걸러 보내 보통은 오지 않음
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '페이지 번호는 1이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '페이지 크기는 10, 20, 50 중 하나여야 합니다.'
        if (!PURCHASE_ORDER_SORT_FIELDS.includes(sort)) details.sort = '정렬 기준은 등록일, 도착 예정일, 총금액 중 하나여야 합니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = '정렬 방향은 asc 또는 desc여야 합니다.'
        if (!statuses.every((s) => (PURCHASE_ORDER_STATUSES as readonly string[]).includes(s))) details.statuses = '알 수 없는 상태입니다.'
        if (startDate !== null && !isValidDate(startDate)) details.startDate = '날짜 형식이 올바르지 않습니다.'
        if (endDate !== null && !isValidDate(endDate)) details.endDate = '날짜 형식이 올바르지 않습니다.'
        if (Object.keys(details).length > 0) return invalid(details)

        // 기간: 종료일이 없으면 오늘, 시작일이 없으면 종료일 90일 전(서버와 같음). 기간 오류는 종료일을 보냈으면 그 칸, 아니면 시작일 칸(서버와 같음)
        const to = endDate ?? today
        const from = startDate ?? addDays(to, -(PURCHASE_ORDER_DEFAULT_DAYS - 1))
        const rangeField = endDate === null ? 'startDate' : 'endDate'
        if (from > to) return invalid({ [rangeField]: '시작일은 종료일보다 늦을 수 없습니다.' })
        if (to > addDays(from, PURCHASE_ORDER_MAX_DAYS - 1)) return invalid({ [rangeField]: '조회 기간은 최대 365일입니다.' })

        const wanted = statuses.length > 0 ? statuses : DEFAULT_STATUSES
        const filtered = db.purchaseOrders.filter((o) => {
            const day = createdDateOf(o)
            return (
                wanted.includes(o.status) &&
                (!vendorCode || o.vendorCode === vendorCode) &&
                day !== null &&
                day >= from &&
                day <= to &&
                (!delayed || isDelayed(o, today)) &&
                // 검색: 주문번호, 공급사 이름(서버 쿼리를 못 봐서 목 가정, 명세 '주문번호, 공급사')
                (!keyword || o.poNumber.toLowerCase().includes(keyword) || o.vendorName.toLowerCase().includes(keyword))
            )
        })
        const rows = filtered.map((o) => toRow(o, today))
        const sign = direction === 'desc' ? -1 : 1
        rows.sort((a, b) => {
            if (missing(a, sort) !== missing(b, sort)) return missing(a, sort) ? 1 : -1
            // 같은 값이면 주문번호 오름차순(공통 규칙: 페이지를 넘겨도 행이 섞이지 않게)
            return (missing(a, sort) ? 0 : sign * compare(a, b, sort)) || a.poNumber.localeCompare(b.poNumber)
        })

        // 범위 밖 페이지는 빈 items + 전체 수(화면이 마지막 페이지로 다시 요청, 서버와 같음)
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),

    // 상세: 없는 번호는 404 PO_NOT_FOUND(코드는 서버 ApiExceptionHandler, 문구는 서버 예외 문구를 못 봐서 목 가정)
    http.get(`${PURCHASE_ORDERS}/:poNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        return ok(toDetail(order))
    }),

    // 확정: 본사 세 역할, 임시저장만(아니면 409). 조건이 맞으면 확정한 사람, 날짜, 시각을 기록(상세 confirmedBy, confirmedDate, confirmedAt)
    http.post(`${PURCHASE_ORDERS}/:poNumber/confirm`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        if (order.status !== 'DRAFT') return statusConflict()
        const today = seoulToday()
        const problem = confirmProblem(order, today)
        if (problem) return fail(400, 'VALIDATION_ERROR', problem.message, problem.details)
        order.status = 'CONFIRMED'
        order.confirmedBy = user.employeeNumber
        order.confirmedDate = today
        order.confirmedAt = seoulDateTime()
        return actionResult(order)
    }),

    // 취소: ADMIN, HQ_MANAGER만(HQ_STAFF는 403, AC-03), 임시저장이나 확정에서(아니면 409). 사유 없음, 재고 변화 없음(FR-PO-09).
    // 취소한 사람과 시각은 서버 상세에 칸이 없어 기록하지 않음(설계 2장)
    http.post(`${PURCHASE_ORDERS}/:poNumber/cancel`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!(HQ_MANAGERS as readonly Role[]).includes(user.role)) return fail(403, 'AUTH_ACCESS_DENIED', '구매 주문을 취소할 권한이 없습니다.')
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        if (order.status !== 'DRAFT' && order.status !== 'CONFIRMED') return statusConflict()
        order.status = 'CANCELED'
        return actionResult(order)
    }),

    // 입고: 본사 세 역할, 확정만(아니면 409, 이미 입고 완료면 여기서 막혀 두 번 더해지지 않음, AC-05). 본문은 가정
    // { receivedDate, lines: [{ lineNo, receivedQuantity }] }(설계 2장): 입고일은 서울 기준 오늘 또는 지난 날(아래 한계 없음, 7장 ④),
    // 모든 줄을 한 번씩 주문 수량 그대로(전량만, 하나라도 다르면 전체 거절, D-02, AC-14).
    // 통과하면 줄마다 납품 창고 재고를 더하고(행이 없으면 0으로 만들어 더함, AC-04 서울 창고 릴레이), version을 올리고, 이동 기록(입고)을 남김
    // (출처 PO 번호는 발주 출고처럼 IV-03을 만들 때 더함).
    // 순서는 발주 도착 목과 같음: 본문을 맨 먼저 읽어, 상태 검사와 반영 사이에 await가 없게(겹쳐 온 두 요청이 둘 다 확정을 보고 두 번 더하지 않게).
    // 같은 처리 재전송의 422(STOCK_CHANGE_KEY_MISMATCH)는 흉내 내지 않음(발주 출고 목과 같음, 재전송은 409)
    http.post(`${PURCHASE_ORDERS}/:poNumber/receive`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        if (order.status !== 'CONFIRMED') return statusConflict()

        const today = seoulToday()
        const { receivedDate, lines } = body
        const details: Record<string, string> = {}
        if (typeof receivedDate !== 'string' || !isValidDate(receivedDate)) details.receivedDate = '입고일을 선택해 주세요.'
        else if (receivedDate > today) details.receivedDate = '입고일은 오늘 또는 지난 날짜여야 합니다.'
        let partial = false
        if (!Array.isArray(lines) || lines.length !== order.lines.length) {
            details.lines = '모든 품목의 입고 수량을 보내 주세요.'
            partial = true
        } else {
            const seen = new Set<number>()
            lines.forEach((line: { lineNo?: unknown; receivedQuantity?: unknown }, i) => {
                const target = order.lines.find((l) => l.lineNo === line?.lineNo)
                if (!target || seen.has(target.lineNo)) {
                    details[`lines[${i}].lineNo`] = '주문에 없는 품목이거나 같은 품목이 두 번 있습니다.'
                    return
                }
                seen.add(target.lineNo)
                if (line.receivedQuantity !== target.orderedQuantity) {
                    details[`lines[${i}].receivedQuantity`] = `주문 수량(${target.orderedQuantity}) 전부만 입고할 수 있습니다.`
                    partial = true
                }
            })
        }
        if (Object.keys(details).length > 0) {
            // 맨 위 문구: 수량 문제면 이유를 넣음(입고 모달은 수량 칸이 없어 토스트로 보여서, 확정 거부와 같은 판단)
            const message = partial ? '주문 수량 전부만 입고할 수 있습니다. 일부만 들어왔다면 공급사와 확인해 주세요.' : '요청 값이 올바르지 않습니다.'
            return fail(400, 'VALIDATION_ERROR', message, details)
        }

        const movedAt = seoulNow()
        for (const line of order.lines) {
            let stock = db.stocks.find((s) => s.warehouseCode === order.targetWarehouseCode && s.sku === line.sku)
            if (!stock) {
                stock = { sku: line.sku, warehouseCode: order.targetWarehouseCode, currentQuantity: 0, safetyStock: null, location: null, lastAdjustedAt: null, version: 0 }
                db.stocks.push(stock)
            }
            stock.currentQuantity += line.orderedQuantity
            stock.version += 1
            line.receivedQuantity = line.orderedQuantity
            db.movements.push({
                sku: line.sku,
                warehouseCode: order.targetWarehouseCode,
                type: 'INBOUND',
                quantity: line.orderedQuantity,
                actorName: user.name,
                movedAt,
            })
        }
        order.status = 'RECEIVED'
        order.receivedBy = user.employeeNumber
        order.receivedDate = receivedDate as string
        order.receivedAt = seoulDateTime()
        return actionResult(order)
    }),
]
