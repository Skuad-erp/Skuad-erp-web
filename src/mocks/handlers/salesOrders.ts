import { http } from 'msw/http'
import type { CreateSalesOrderResult } from '@/shared/api'
import { env } from '@/shared/config'
import { currentUser, db, seoulNow, type MockSalesOrder } from '../db'
import { fail, ok, unauthorized } from '../respond'

const SALES_ORDERS = `${env.apiBaseUrl}/api/sales-orders`
const MAX_LINES = 100 // FR-SO-02 품목 1~100줄
const MAX_MEMO = 500 // FR-SO-02 메모 최대 500자
const MAX_DESIRED_DAYS = 60 // FR-SO-02 도착 희망일은 오늘부터 60일 뒤까지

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

export const salesOrdersHandlers = [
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
        // 비활성 지점 거부는 흉내 내지 않음 — 하나뿐인 비활성 지점(WH-BR-016)에 속한 목 사용자가 없어 부딪힐 일이 없음
        const branch = db.warehouses.find((w) => w.warehouseCode === user.tenancyCode)
        if (!branch?.supplyWarehouseCode) return fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') // 목 시드가 깨졌을 때만

        const order: MockSalesOrder = {
            soNumber: nextSoNumber(),
            fromWarehouseCode: branch.supplyWarehouseCode,
            toWarehouseCode: branch.warehouseCode,
            status: 'REQUESTED',
            urgency: urgency as MockSalesOrder['urgency'],
            desiredArrivalDate: desiredArrivalDate as string,
            memo: (memo as string | null) || null, // 빈 문자열도 메모 없음으로
            requestedBy: user.employeeNumber,
            requestedAt: seoulNow(),
            approvedBy: null,
            shippedDate: null,
            arrivedDate: null,
            // 부품명 · 단위는 지금 값을 복사해 둠(거래 시점 값 보존 — FR-SO-02)
            lines: (lines as { sku: string; quantity: number }[]).map((line, i) => {
                const item = db.items.find((it) => it.sku === line.sku)!
                return { lineNo: i + 1, sku: item.sku, itemName: item.name, unit: item.unit, quantity: line.quantity, receivedQuantity: null }
            }),
        }
        db.salesOrders.push(order)
        return ok<CreateSalesOrderResult>({ soNumber: order.soNumber, status: 'REQUESTED' }, 201)
    }),
]
