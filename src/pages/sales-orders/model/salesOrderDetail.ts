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

// TODO: 서버 확정 전 가정(차이 사유 코드 이름)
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

// 담당자 칸. 이름이 있으면 값은 이름이고 사번은 보조 글자로, 없으면 사번. 사번도 없으면(시드 주문) 빈 표시
// TODO: 서버 확정 전 가정(이름, 직급은 확인 대기)
export function personCell(employeeNumber: string | null, name: string | undefined, extra: readonly (string | null | undefined)[] = []) {
    if (!employeeNumber) return { value: '—', meta: undefined }
    const meta = [name ? employeeNumber : undefined, ...extra].filter(Boolean).join(' · ')
    return { value: name ?? employeeNumber, meta: meta || undefined }
}

// 출고 창고 이름이 없으면 코드(본사 창고는 소속 목록으로 이름을 못 바꿈)
// TODO: 서버 확정 전 가정(상세의 출고 창고 이름은 확인 대기)
export const fromWarehouseLabel = (order: Pick<SalesOrderDetail, 'fromWarehouseCode' | 'fromWarehouseName'>) =>
    order.fromWarehouseName ?? order.fromWarehouseCode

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

// 처리 모달 대상 줄. 예: 'SO-2026-0004 (서울 강남지점) 1개 품목, 총 ₩255,000'
// 금액에 쉼표가 있어 지점은 괄호로 묶음. 지점 이름이 빈 값이면 그 부분만 뺌
export const orderSummaryLine = (order: OrderSummary, branchLabel: string) => {
    const branch = branchLabel ? ` (${branchLabel})` : ''
    return `${order.soNumber}${branch} ${order.lineCount}개 품목, 총 ₩${formatNumber(order.totalAmount)}`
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
