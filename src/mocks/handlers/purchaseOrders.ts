import { http } from 'msw/http'
import {
    PURCHASE_ORDER_DEFAULT_DAYS,
    PURCHASE_ORDER_MAX_DAYS,
    PURCHASE_ORDER_SORT_FIELDS,
    PURCHASE_ORDER_STATUSES,
    type CreatePurchaseOrderResult,
    type ProcurementDashboard,
    type PurchaseOrderActionResult,
    type PurchaseOrderDetail,
    type PurchaseOrderRow,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
    type PurchaseOrderSummary,
} from '@/shared/api'
import { env } from '@/shared/config'
import { addDays, HQ, HQ_MANAGERS, isValidDate, oneYearLater, seoulToday, type Role } from '@/shared/lib'
import { currentUser, db, seoulDateTime, seoulOffsetDateTime, type MockPurchaseOrder, type MockPurchaseOrderLine } from '../db'
import { delayDaysOf, itemSummaryOf } from '../dashboard'
import { fail, ok, unauthorized } from '../respond'

const PURCHASE_ORDERS = `${env.apiBaseUrl}/api/purchase-orders`
const PAGE_SIZES = ['10', '20', '50'] // 서버 PurchaseOrderListRequest와 같음
const DEFAULT_STATUSES: readonly PurchaseOrderStatus[] = ['DRAFT', 'CONFIRMED', 'RECEIVED'] // 상태를 안 보내면 취소 제외(서버와 같음)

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

// 처리 요청(확정, 취소, 입고) 공통. 확정과 취소의 코드와 문구는 서버(PurchaseOrderService, PurchaseOrder, cc5e74a)와 같음.
// 입고는 서버에 아직 없어 목 가정(설계 7장 ⑤). 화면은 코드로 나누지 않고 서버 문구 토스트 + 재조회만 함(12/2)
const notFound = () => fail(404, 'PO_NOT_FOUND', '구매 주문을 찾을 수 없습니다.')
const statusConflict = (message = '이미 처리된 구매 주문입니다. 바뀐 상태를 확인해 주세요.') => fail(409, 'PO_STATUS_CONFLICT', message)
const actionResult = (order: MockPurchaseOrder) => ok<PurchaseOrderActionResult>({ poNumber: order.poNumber, status: order.status })

// ── 초안 작성과 수정(PO-02). 순서와 문구는 서버(PurchaseOrderCreateRequest, PurchaseOrderUpdateRequest, PurchaseOrderService, 883a71c).
// 서버는 두 번에 나눠 막음: ① 본문 형식(Jackson, Bean Validation): 못 읽는 값은 400 REQUEST_INVALID_FORMAT(칸 없음), 나머지는
// 칸마다 모아 400 VALIDATION_ERROR ② 업무 검사(서비스): 앞에서부터 처음 걸린 칸 하나만 400. 목도 같은 두 단계 ──

const SKU_PATTERN = /^[A-Z0-9-]{1,50}$/
const DRAFT_MAX_LINES = 100
const NOTE_MAX = 500

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const problem = (field: string, message: string) => invalid({ [field]: message })
// 수정의 409 두 가지(코드와 문구는 서버 예외 그대로). 화면은 둘 다 문구 토스트 + PO-03(이슈 #85 12/12 결정)
const draftOnly = () => fail(409, 'PO_STATUS_CONFLICT', '초안 상태의 구매 주문만 수정할 수 있습니다.')
const versionConflict = () => fail(409, 'PO_VERSION_CONFLICT', '다른 변경이 이미 저장되었습니다. 구매 주문을 다시 조회해 주세요.')

type DraftLineInput = { sku?: unknown; orderedQuantity?: unknown } | null
type DraftLine = { sku: string; orderedQuantity: number }
type FieldProblem = { field: string; message: string }

const isBlank = (value: unknown) => typeof value !== 'string' || value.trim() === ''

// ① 본문 형식. has(칸): 작성은 모든 칸을, 수정은 보낸 칸만 봄. 못 읽는 값(날짜 꼴이 아닌 예정일, 배열이 아닌 품목, 정수가 아닌 수량)이면
// 'format', 아니면 칸별 문구(없으면 빈 객체). 공급사와 창고가 비었는지는 작성만 여기서 봄(수정은 보냈을 때 업무 검사에서)
function draftFormatProblem(body: Record<string, unknown>, has: (field: string) => boolean, create: boolean): 'format' | Record<string, string> {
    const { vendorCode, targetWarehouseCode, expectedArrivalDate, note, lines } = body
    if (has('expectedArrivalDate') && expectedArrivalDate != null && !(typeof expectedArrivalDate === 'string' && isValidDate(expectedArrivalDate)))
        return 'format'
    if (has('lines') && lines != null && !Array.isArray(lines)) return 'format'
    const list: DraftLineInput[] = Array.isArray(lines) ? lines : []
    if (list.some((line) => line?.orderedQuantity != null && !Number.isSafeInteger(line.orderedQuantity))) return 'format'

    const details: Record<string, string> = {}
    if (create && isBlank(vendorCode)) details.vendorCode = '공급사 코드를 입력해 주세요.'
    if (create && isBlank(targetWarehouseCode)) details.targetWarehouseCode = '납품 창고 코드를 입력해 주세요.'
    else if (typeof targetWarehouseCode === 'string' && targetWarehouseCode.length > 32) details.targetWarehouseCode = '납품 창고 코드는 32자 이하여야 합니다.'
    if (typeof note === 'string' && note.length > NOTE_MAX) details.note = `메모는 ${NOTE_MAX}자 이하여야 합니다.`
    if (list.length > DRAFT_MAX_LINES) details.lines = `품목은 최대 ${DRAFT_MAX_LINES}줄까지 입력할 수 있습니다.`
    list.forEach((line, i) => {
        if (line === null) {
            details[`lines[${i}]`] = '빈 품목은 입력할 수 없습니다.'
            return
        }
        if (isBlank(line.sku)) details[`lines[${i}].sku`] = '부품 코드를 입력해 주세요.'
        else if ((line.sku as string).length > 64) details[`lines[${i}].sku`] = '부품 코드는 64자 이하여야 합니다.'
        if (line.orderedQuantity == null) details[`lines[${i}].orderedQuantity`] = '주문 수량을 입력해 주세요.'
        else if ((line.orderedQuantity as number) <= 0) details[`lines[${i}].orderedQuantity`] = '주문 수량은 1 이상이어야 합니다.'
    })
    return details
}

// 예정일(넣었을 때만): 서울 오늘부터 1년 뒤 같은 날까지(서버 validateDraftExpectedArrivalDate)
const arrivalDateProblem = (date: string | null, today: string) =>
    date !== null && (date < today || date > oneYearLater(today)) ? '도착 예정일은 오늘부터 1년 뒤까지 입력할 수 있습니다.' : null

// 품목: SKU 앞뒤 공백을 빼고 대문자로 바꾼 뒤 꼴과 중복을 봄(서버 normalizeDraftLines). 처음 걸린 줄 하나만
function normalizeLines(lines: DraftLineInput[]): { lines: DraftLine[] } | FieldProblem {
    const seen = new Set<string>()
    const result: DraftLine[] = []
    for (const [i, line] of lines.entries()) {
        const sku = String(line?.sku).trim().toUpperCase()
        if (!SKU_PATTERN.test(sku)) return { field: `lines[${i}].sku`, message: '부품 코드는 영문 대문자, 숫자, 하이픈으로 1~50자여야 합니다.' }
        if (seen.has(sku)) return { field: `lines[${i}].sku`, message: '같은 부품은 주문에 한 번만 추가할 수 있습니다.' }
        seen.add(sku)
        result.push({ sku, orderedQuantity: line?.orderedQuantity as number })
    }
    return { lines: result }
}

// 새로 담는 부품만 봄(이미 담긴 SKU는 건너뜀, 비활성이 됐어도 그대로 둘 수 있음): 없는 부품, 비활성 부품(서버 lookupDraftItems)
function newItemProblem(lines: readonly DraftLine[], savedSkus: ReadonlySet<string>): FieldProblem | null {
    for (const [i, line] of lines.entries()) {
        if (savedSkus.has(line.sku)) continue
        const item = db.items.find((it) => it.sku === line.sku)
        if (!item) return { field: `lines[${i}].sku`, message: '존재하지 않는 부품 코드입니다.' }
        if (!item.active) return { field: `lines[${i}].sku`, message: '활성 부품만 주문할 수 있습니다.' }
    }
    return null
}

const isActiveHqWarehouse = (code: string) => db.warehouses.some((w) => w.warehouseCode === code && w.type === 'HQ' && w.active)
const findActiveVendor = (code: string) => db.vendors.find((v) => v.vendorCode === code && v.active)

// 확정 조건(FR-PO-06, 서버 confirmDraft 순서와 문구, cc5e74a): 예정일 없음, 오늘부터 1년 밖 → 메모 500자 초과 → 품목 0줄이나 100줄 초과 →
// 납품 창고가 활성 본사 창고 아님 → 부품 없음, 비활성 → 공급사 비활성. 처음 걸린 칸 하나만 400 VALIDATION_ERROR(맨 위 문구는
// 늘 '요청 값이 올바르지 않습니다.', 이유는 details에만, #93). 서버가 잠근 뒤 보는 version 충돌(409)은 목에 겹치는 요청이 없어 흉내 내지 않음
function confirmProblem(order: MockPurchaseOrder, today: string): FieldProblem | null {
    if (order.expectedArrivalDate === null) return { field: 'expectedArrivalDate', message: '도착 예정일을 입력해 주세요.' }
    const arrival = arrivalDateProblem(order.expectedArrivalDate, today)
    if (arrival) return { field: 'expectedArrivalDate', message: arrival }
    if (order.note !== null && order.note.length > NOTE_MAX) return { field: 'note', message: `메모는 ${NOTE_MAX}자 이하여야 합니다.` }
    if (order.lines.length === 0 || order.lines.length > DRAFT_MAX_LINES)
        return { field: 'lines', message: `확정하려면 품목이 1~${DRAFT_MAX_LINES}줄이어야 합니다.` }
    if (!isActiveHqWarehouse(order.targetWarehouseCode)) return { field: 'targetWarehouseCode', message: '활성 본사 납품 창고를 선택해 주세요.' }
    const itemProblem = newItemProblem(order.lines, new Set())
    if (itemProblem) return itemProblem
    if (!findActiveVendor(order.vendorCode)) return { field: 'vendorCode', message: '활성 공급사를 선택해 주세요.' }
    return null
}

// 새 줄: 부품의 지금 이름, 단위, 단가를 주문에 복사(거래 시점 값 보존, FR-PO-07, AC-06)
function newLine(lineNo: number, line: DraftLine): MockPurchaseOrderLine {
    const item = db.items.find((it) => it.sku === line.sku)!
    return { lineNo, sku: item.sku, itemName: item.name, unit: item.unit, unitPrice: item.unitPrice, orderedQuantity: line.orderedQuantity, receivedQuantity: 0 }
}

// 다음 PO 번호: 지금 가장 큰 일련번호 + 1(시드 0001~0008 → 새 주문은 0009부터), 연도는 서울 올해(서버는 DB 시퀀스)
function nextPoNumber() {
    const max = Math.max(0, ...db.purchaseOrders.map((o) => Number(o.poNumber.split('-')[2])))
    return `PO-${seoulToday().slice(0, 4)}-${String(max + 1).padStart(4, '0')}`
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

    // 구매 대시보드(FR-PO-12) — 본사 역할만(guard). 확정만 세고 기간 제한이 없음(위쪽 숫자의 90일과 다름).
    // 서버 PurchaseOrderRepository findDashboardCounts, findDelayedDashboardOrders와 같은 계산
    http.get(`${env.apiBaseUrl}/api/procurement/dashboard`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const today = seoulToday()
        const dueThrough = addDays(today, 7)
        const confirmed = db.purchaseOrders.filter((o) => o.status === 'CONFIRMED')
        // 예정일이 오늘보다 앞인 확정 주문(isDelayed와 같은 기준). 예정일을 값으로 꺼내 둬 정렬, 응답에서 null을 다시 따지지 않음
        const delayed = confirmed
            .flatMap((order) => (order.expectedArrivalDate !== null && order.expectedArrivalDate < today ? [{ order, expected: order.expectedArrivalDate }] : []))
            .sort((a, b) => a.expected.localeCompare(b.expected) || a.order.poNumber.localeCompare(b.order.poNumber))
        return ok({
            confirmedCount: confirmed.length,
            dueWithin7DaysCount: confirmed.filter(
                (o) => o.expectedArrivalDate !== null && o.expectedArrivalDate >= today && o.expectedArrivalDate <= dueThrough,
            ).length,
            delayedCount: delayed.length,
            delayedOrders: delayed.map(({ order, expected }) => ({
                poNumber: order.poNumber,
                orderType: 'PO',
                targetWarehouseCode: order.targetWarehouseCode,
                expectedArrivalDate: expected,
                itemSummary: itemSummaryOf(order.lines),
                delayDays: delayDaysOf(expected, today),
            })),
        } satisfies ProcurementDashboard)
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

    // 초안 작성(PO-API-04): 본사 세 역할. 형식 → 예정일 → 품목 꼴과 중복 → 납품 창고 → 새 부품 → 공급사 순으로 막음(서버 createDraft 순서).
    // 통과하면 임시저장으로 만들고 201 { poNumber, status }. 공급사 이름은 그때 이름을 주문에 저장(FR-PO-06)
    http.post(PURCHASE_ORDERS, async ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const format = draftFormatProblem(body, () => true, true)
        if (format === 'format') return formatError()
        if (Object.keys(format).length > 0) return invalid(format)

        const expectedArrivalDate = (body.expectedArrivalDate ?? null) as string | null
        const dateProblem = arrivalDateProblem(expectedArrivalDate, seoulToday())
        if (dateProblem) return problem('expectedArrivalDate', dateProblem)
        const normalized = normalizeLines((body.lines ?? []) as DraftLineInput[])
        if ('field' in normalized) return problem(normalized.field, normalized.message)
        const warehouseCode = body.targetWarehouseCode as string
        if (!isActiveHqWarehouse(warehouseCode)) return problem('targetWarehouseCode', '활성 본사 납품 창고를 선택해 주세요.')
        const itemProblem = newItemProblem(normalized.lines, new Set())
        if (itemProblem) return problem(itemProblem.field, itemProblem.message)
        const vendor = findActiveVendor(body.vendorCode as string)
        if (!vendor) return problem('vendorCode', '활성 공급사를 선택해 주세요.')

        const order: MockPurchaseOrder = {
            poNumber: nextPoNumber(),
            vendorCode: vendor.vendorCode,
            vendorName: vendor.name,
            targetWarehouseCode: warehouseCode,
            status: 'DRAFT',
            version: 0,
            expectedArrivalDate,
            note: (body.note ?? null) as string | null,
            createdBy: user.employeeNumber,
            createdAt: seoulDateTime(),
            confirmedBy: null,
            confirmedDate: null,
            confirmedAt: null,
            receivedBy: null,
            receivedDate: null,
            receivedAt: null,
            lines: normalized.lines.map((line, i) => newLine(i + 1, line)),
        }
        db.purchaseOrders.push(order)
        return ok<CreatePurchaseOrderResult>({ poNumber: order.poNumber, status: order.status }, 201)
    }),

    // 상세: 없는 번호는 404 PO_NOT_FOUND(코드는 서버 ApiExceptionHandler, 문구는 서버 예외 문구를 못 봐서 목 가정)
    http.get(`${PURCHASE_ORDERS}/:poNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        return ok(toDetail(order))
    }),

    // 초안 수정(PO-API-05): 본사 세 역할, 본문에 version 필수. 보낸 칸만 바꾸고 안 보낸 칸은 그대로(서버 updateDraft).
    // 순서: 형식 → 없는 번호 404 → 임시저장이 아니면 409 PO_STATUS_CONFLICT → version이 다르면 409 PO_VERSION_CONFLICT → 보낸 공급사나
    // 창고가 비었는지 → 예정일 → 품목 꼴과 중복 → 납품 창고(안 보냈으면 저장된 창고가 아직 활성 본사인지) → 새 부품 →
    // 공급사(안 보냈으면 저장된 공급사가 아직 활성인지, 그래서 비활성이 된 공급사로는 저장할 수 없음, 설계 5장 ⑧).
    // 품목은 보내면 남길 품목 전체: 이미 담긴 SKU는 저장 단가 그대로 수량만, 새 SKU는 지금 단가로 끝 줄 번호 다음에, 빠진 SKU는 지움.
    // 공급사 이름은 저장할 때의 이름으로 다시 씀(공급사를 바꾸면 새 이름, FR-PO-06). 응답은 수정된 상세
    http.patch(`${PURCHASE_ORDERS}/:poNumber`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const body = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const has = (field: string) => field in body
        const { version } = body
        if (version != null && !Number.isSafeInteger(version)) return formatError()
        const format = draftFormatProblem(body, has, false)
        if (format === 'format') return formatError()
        if (version == null) format.version = '주문 버전을 입력해 주세요.'
        else if ((version as number) < 0) format.version = '주문 버전은 0 이상이어야 합니다.'
        if (Object.keys(format).length > 0) return invalid(format)

        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        if (order.status !== 'DRAFT') return draftOnly()
        if (order.version !== version) return versionConflict()

        if (has('vendorCode') && isBlank(body.vendorCode)) return problem('vendorCode', '공급사 코드를 입력해 주세요.')
        if (has('targetWarehouseCode') && isBlank(body.targetWarehouseCode)) return problem('targetWarehouseCode', '납품 창고 코드를 입력해 주세요.')
        const expectedArrivalDate = has('expectedArrivalDate') ? ((body.expectedArrivalDate ?? null) as string | null) : order.expectedArrivalDate
        const dateProblem = has('expectedArrivalDate') ? arrivalDateProblem(expectedArrivalDate, seoulToday()) : null
        if (dateProblem) return problem('expectedArrivalDate', dateProblem)
        if (has('lines') && body.lines === null) return problem('lines', '품목은 배열로 입력해 주세요.')
        const normalized = normalizeLines(has('lines') ? (body.lines as DraftLineInput[]) : [])
        if ('field' in normalized) return problem(normalized.field, normalized.message)
        const warehouseCode = has('targetWarehouseCode') ? (body.targetWarehouseCode as string) : order.targetWarehouseCode
        if (!isActiveHqWarehouse(warehouseCode)) return problem('targetWarehouseCode', '활성 본사 납품 창고를 선택해 주세요.')
        const itemProblem = newItemProblem(normalized.lines, new Set(order.lines.map((line) => line.sku)))
        if (itemProblem) return problem(itemProblem.field, itemProblem.message)
        const vendor = findActiveVendor(has('vendorCode') ? (body.vendorCode as string) : order.vendorCode)
        if (!vendor) return problem('vendorCode', '활성 공급사를 선택해 주세요.')

        order.vendorCode = vendor.vendorCode
        order.vendorName = vendor.name
        order.targetWarehouseCode = warehouseCode
        order.expectedArrivalDate = expectedArrivalDate
        if (has('note')) order.note = (body.note ?? null) as string | null
        if (has('lines')) {
            let lastLineNo = Math.max(0, ...order.lines.map((line) => line.lineNo))
            order.lines = normalized.lines
                .map((line) => {
                    const saved = order.lines.find((l) => l.sku === line.sku)
                    return saved ? { ...saved, orderedQuantity: line.orderedQuantity } : newLine(++lastLineNo, line)
                })
                .sort((x, y) => x.lineNo - y.lineNo)
        }
        // 서버는 값이 바뀌었을 때만 올림(JPA 버전). 목은 저장할 때마다 올림(목 가정, 화면은 늘 응답 뒤 상세를 다시 받아 차이 없음)
        order.version += 1
        return ok(toDetail(order))
    }),

    // 확정: 본사 세 역할, 임시저장만(아니면 409). 조건이 맞으면 확정한 사람, 날짜, 시각을 기록(상세 confirmedBy, confirmedDate, confirmedAt)
    http.post(`${PURCHASE_ORDERS}/:poNumber/confirm`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        if (order.status !== 'DRAFT') return statusConflict('초안 상태의 구매 주문만 확정할 수 있습니다.')
        const today = seoulToday()
        const confirmIssue = confirmProblem(order, today)
        if (confirmIssue) return problem(confirmIssue.field, confirmIssue.message)
        order.status = 'CONFIRMED'
        order.version += 1
        order.confirmedBy = user.employeeNumber
        order.confirmedDate = today
        order.confirmedAt = seoulDateTime()
        return ok(toDetail(order)) // 서버처럼 상세 전체(화면은 쓰지 않고 다시 받음)
    }),

    // 취소: ADMIN, HQ_MANAGER만(HQ_STAFF는 403, AC-03), 임시저장이나 확정에서(아니면 409). 사유 없음, 재고 변화 없음(FR-PO-09).
    // 취소한 사람과 시각은 서버 상세에 칸이 없어 기록하지 않음(설계 2장)
    http.post(`${PURCHASE_ORDERS}/:poNumber/cancel`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        if (!(HQ_MANAGERS as readonly Role[]).includes(user.role)) return fail(403, 'AUTH_ACCESS_DENIED', '이 기능을 사용할 권한이 없습니다.')
        const order = db.purchaseOrders.find((o) => o.poNumber === params.poNumber)
        if (!order) return notFound()
        // 서버는 입고가 진행 중이거나 결과 미확인이어도 같은 코드로 막음(문구 다름). 목 입고는 한 번에 끝나 그 상태가 없음
        if (order.status !== 'DRAFT' && order.status !== 'CONFIRMED') return statusConflict('초안 또는 확정 상태의 구매 주문만 취소할 수 있습니다.')
        order.status = 'CANCELED'
        order.version += 1
        return ok(toDetail(order))
    }),

    // 입고: 본사 세 역할, 확정만(아니면 409, 이미 입고 완료면 여기서 막혀 두 번 더해지지 않음, AC-05). 본문은 가정
    // { receivedDate, lines: [{ lineNo, receivedQuantity }] }(설계 2장): 입고일은 서울 기준 오늘 또는 지난 날(아래 한계 없음, 7장 ④),
    // 모든 줄을 한 번씩 주문 수량 그대로(전량만, 하나라도 다르면 전체 거절, D-02, AC-14).
    // 통과하면 줄마다 납품 창고 재고를 더하고(행이 없으면 0으로 만들어 더함, AC-04 서울 창고 릴레이), version을 올리고, 이동 기록(입고)을 남김
    // (사유 PO_RECEIPT, 출처 PO 번호. IV-03 목록이 읽음).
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
            // 맨 위 문구: 수량 문제면 이유를 넣음(입고 모달은 수량 칸이 없어 토스트로 message를 보여서). 서버 입고가 나오면 대조(목 가정)
            const message = partial ? '주문 수량 전부만 입고할 수 있습니다. 일부만 들어왔다면 공급사와 확인해 주세요.' : '요청 값이 올바르지 않습니다.'
            return fail(400, 'VALIDATION_ERROR', message, details)
        }
        // 납품 창고가 비활성이면 거절(FR-IF-02 'PO_RECEIVE: 활성 HQ 창고'). 확정 때 본 활성은 그 뒤 WH-01에서 바뀔 수 있어(FR-WH-04의
        // 비활성 거절 조건에 입고 대기 주문은 없음) 입고 때 다시 봄(PR #98 리뷰). 순서는 발주 도착 목과 같음: 칸 검사 → 창고 활성 → 반영.
        // 코드는 공통 규칙의 400 WAREHOUSE_INACTIVE, 문구는 목 가정. 입고 모달은 거절로 보고 닫은 뒤 서버 문구 토스트
        if (!db.warehouses.find((w) => w.warehouseCode === order.targetWarehouseCode)?.active) {
            return fail(400, 'WAREHOUSE_INACTIVE', '납품 창고가 비활성이라 입고할 수 없습니다.', { warehouseCode: order.targetWarehouseCode })
        }

        const movedAt = seoulOffsetDateTime()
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
                reason: 'PO_RECEIPT',
                sourceType: 'PO',
                sourceNo: order.poNumber,
                actorEmployeeNo: user.employeeNumber,
                actorName: user.name,
                movedAt,
            })
        }
        order.status = 'RECEIVED'
        order.version += 1
        order.receivedBy = user.employeeNumber
        order.receivedDate = receivedDate as string
        order.receivedAt = seoulDateTime()
        return actionResult(order)
    }),
]
