// SO-02 발주 상세에 보일 글자 만들기. 화면은 여기서 만든 글자만 그림
import type {
    SalesOrderDetail,
    SalesOrderDifferenceReason,
    SalesOrderLine,
    SalesOrderRejectReason,
    SalesOrderRow,
    SalesOrderUrgency,
    StockInsufficientDetails,
} from '@/shared/api'
import { formatNumber } from '@/shared/lib'

export const REJECT_REASON_LABEL: Record<SalesOrderRejectReason, string> = {
    OUT_OF_STOCK: '재고 부족',
    POLICY_VIOLATION: '정책 위반',
    DUPLICATE_REQUEST: '중복 요청',
    OTHER: '기타',
}

export const DIFFERENCE_REASON_LABEL: Record<SalesOrderDifferenceReason, string> = {
    MISSING_INBOUND: '배송 누락',
    DAMAGED: '파손',
    OTHER: '기타',
}

export const URGENCY_LABEL: Record<SalesOrderUrgency, string> = { NORMAL: '일반', URGENT: '긴급' }

// 모르는 코드가 오면 빈칸 대신 코드 그대로 보여 줌
export const labelOf = <T extends string>(labels: Record<T, string>, code: T) => labels[code] ?? code

// '2026-11-25 (수)' 꼴. UTC 자정으로 읽어 시간대와 상관없이 같은 요일이 나옴
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
export const formatDateWithWeekday = (date: string) => `${date} (${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]})`

// KPI 1 발주 처리 시간: 요청 저장 시각부터 출고 처리 시각까지, 목표 4시간 이내(백엔드 요구사항 7.4 프로젝트 KPI)
export const SHIP_TARGET_HOURS = 4
export type ShipLeadTime = { minutes: number; withinTarget: boolean }

// 오프셋 없는 서울 시각을 초까지(같은 기준 UTC의 밀리초)와 소수 초로 나눔. 서울은 서머타임이 없어 빼기만 하면 됨
// 소수 초도 셈(Spring 기본은 붙을 수 있음). 버리면 4시간을 1초 안으로 넘긴 주문이 이내로 보임
// 소수 초는 따로 빼서 더함(큰 밀리초에 더하면 백만분의 1초 자리가 사라짐)
function partsOf(value: string) {
    return { whole: Date.parse(`${value.slice(0, 19)}Z`), fraction: Number(`0${/^\.\d+/.exec(value.slice(19))?.[0] ?? ''}`) }
}

// 둘 중 하나라도 없으면(시드 주문) null. 계산에서 빼야 해서 시각을 지어내지 않음
export function shipLeadTimeOf(requestedAt: string | null, shippedAt: string | null): ShipLeadTime | null {
    if (!requestedAt || !shippedAt) return null
    const from = partsOf(requestedAt)
    const to = partsOf(shippedAt)
    const ms = to.whole - from.whole + (to.fraction - from.fraction) * 1000
    if (Number.isNaN(ms)) return null
    const elapsed = Math.max(0, ms)
    return { minutes: Math.floor(elapsed / 60000), withinTarget: elapsed <= SHIP_TARGET_HOURS * 3600 * 1000 }
}

// '2시간 15분', '1일 3시간', '1분 미만'. 0인 단위는 뺌
export function formatLeadTime(minutes: number) {
    const days = Math.floor(minutes / 1440)
    const hours = Math.floor((minutes % 1440) / 60)
    const mins = minutes % 60
    if (days > 0) return hours > 0 ? `${days}일 ${hours}시간` : `${days}일`
    if (hours > 0) return mins > 0 ? `${hours}시간 ${mins}분` : `${hours}시간`
    return mins > 0 ? `${mins}분` : '1분 미만'
}

// 단위별 합계('EA 30'). 다른 단위는 더하지 않고 단위마다 따로 적음, 처음 나온 단위 순서
export function quantityByUnit(
    lines: readonly SalesOrderLine[],
    pick: (line: SalesOrderLine) => number,
    separator = ' · ',
    format: (value: number) => string = formatNumber,
) {
    const totals = new Map<string, number>()
    for (const line of lines) totals.set(line.unit, (totals.get(line.unit) ?? 0) + pick(line))
    return [...totals].map(([unit, total]) => `${unit} ${format(total)}`).join(separator)
}

// 도착 차이는 도착에서 출고를 뺀 값. 서버 differenceQuantity는 부호가 반대라 안 씀
export const differenceOf = (line: SalesOrderLine) => (line.receivedQuantity === null ? null : line.receivedQuantity - line.orderedQuantity)

// 가용 재고가 요청 수량보다 적은 줄. 화면을 연 때 값이고 최종 판단은 서버가 함
// 가용 재고가 null인 줄은 부족을 모르니 넣지 않음(승인, 출고 409가 알려 줌)
export type ShortageRow = { sku: string; itemName: string; requestedQuantity: number; availableQuantity: number }

export const shortageRowsOf = (lines: readonly SalesOrderLine[]): ShortageRow[] =>
    lines.flatMap((line) =>
        line.availableQuantity !== null && line.availableQuantity < line.orderedQuantity
            ? [{ sku: line.sku, itemName: line.itemName, requestedQuantity: line.orderedQuantity, availableQuantity: line.availableQuantity }]
            : [],
    )

// 처리 모달의 주문 요약. 행 메뉴에서 연 모달은 상세 없이 목록 줄 값으로 그림
export type OrderSummary = Pick<SalesOrderRow, 'soNumber' | 'lineCount' | 'totalAmount'>

export const summaryOf = (order: SalesOrderDetail): OrderSummary => ({
    soNumber: order.soNumber,
    lineCount: order.lines.length,
    totalAmount: order.totalAmount,
})

// 처리 모달 대상 줄. 예: 'SO-2026-0004 (서울 강남지점) 1개 품목, 총 255,000원'
// 금액에 쉼표가 있어 지점은 괄호로 묶음. 지점 이름이 빈 값이면 그 부분만 뺌
export const orderSummaryLine = (order: OrderSummary, branchLabel: string) => {
    const branch = branchLabel ? ` (${branchLabel})` : ''
    return `${order.soNumber}${branch} ${order.lineCount}개 품목, 총 ${formatNumber(order.totalAmount)}원`
}

// 409 STOCK_INSUFFICIENT의 details.items를 부족 표 줄로. 부품명은 주문 품목에서 찾음(없으면 SKU)
// 409 뒤 상세를 다시 받지 못했을 때만 씀
export function shortageRowsFromDetails(details: unknown, lines: readonly SalesOrderLine[]): ShortageRow[] {
    const items = (details as Partial<StockInsufficientDetails> | null)?.items
    if (!Array.isArray(items)) return [] // 모양이 다르면 띠 없이 토스트만
    return items.map((item) => ({
        sku: item.sku,
        itemName: lines.find((line) => line.sku === item.sku)?.itemName ?? item.sku,
        requestedQuantity: item.requestedQuantity,
        availableQuantity: item.availableQuantity,
    }))
}
