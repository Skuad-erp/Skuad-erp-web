// SO-02 발주 상세 표시 — 사유 이름 · 날짜 · 담당자 · 수량 묶음 · 부족 줄. 화면(ui)은 여기서 만든 글자만 그림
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

// 거절 사유 — FR-SO-07 이름 그대로(화면 명세 SO-02)
export const REJECT_REASON_LABEL: Record<SalesOrderRejectReason, string> = {
    OUT_OF_STOCK: '재고 부족',
    POLICY_VIOLATION: '정책 위반',
    DUPLICATE_REQUEST: '중복 요청',
    OTHER: '기타',
}

// 도착 차이 사유 — FR-SO-10 이름(배송 누락 · 파손 · 기타). 코드 이름은 가정(shared/api 주석)
export const DIFFERENCE_REASON_LABEL: Record<SalesOrderDifferenceReason, string> = {
    MISSING_INBOUND: '배송 누락',
    DAMAGED: '파손',
    OTHER: '기타',
}

export const URGENCY_LABEL: Record<SalesOrderUrgency, string> = { NORMAL: '일반', URGENT: '긴급' }

// 모르는 코드가 오면(명세 확정 전 이름이 다를 때) 빈칸 대신 코드 그대로 — 사유가 사라져 보이지 않게
export const labelOf = <T extends string>(labels: Record<T, string>, code: T) => labels[code] ?? code

// 업무일 + 요일 — '2026-11-25 (수)'(Figma SO-02 출고일). 날짜만 계산하려고 UTC 자정으로 읽음(시간대와 상관없이 같은 요일)
const WEEKDAYS = ['일', '월', '화', '수', '목', '금', '토']
export const formatDateWithWeekday = (date: string) => `${date} (${WEEKDAYS[new Date(`${date}T00:00:00Z`).getUTCDay()]})`

// 담당자 칸의 값과 보조 글자. 서버는 사번만 주고 이름, 직급은 확인 대기(신다솔 ⑬)라 이름이 있으면 값은 이름, 보조 글자는
// 사번과 덧붙일 것(요청자 직급, 승인일), 없으면 값은 사번. 보조 글자 꼴은 전과 같음(Figma 요청자 칸). 사번이 없으면(시드 주문) "—"
export function personCell(employeeNumber: string | null, name: string | undefined, extra: readonly (string | null | undefined)[] = []) {
    if (!employeeNumber) return { value: '—', meta: undefined }
    const meta = [name ? employeeNumber : undefined, ...extra].filter(Boolean).join(' · ')
    return { value: name ?? employeeNumber, meta: meta || undefined }
}

// 출고 창고 이름. 상세에 이름이 아직 없어(확인 대기, 신다솔 ⑬) 없으면 코드(본사 창고는 소속 목록으로 이름을 못 바꿈)
export const fromWarehouseLabel = (order: Pick<SalesOrderDetail, 'fromWarehouseCode' | 'fromWarehouseName'>) =>
    order.fromWarehouseName ?? order.fromWarehouseCode

// 단위별 합계 — 'EA 30'. 단위가 섞이면 단위마다 따로 적어 이어 붙임(공통 규칙 '총 수량 표기': 다른 단위를 더하지 않음, 기본 나눔표는 가운뎃점). 처음 나온 단위 순서.
// 나눔표와 숫자 표기는 바꿀 수 있음 — SO-06 확인 모달은 괄호 안이라 쉼표, 차이는 부호를 붙여 'EA −2'(SO-06 설계 결정 ⑥)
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

// 도착 차이 — 도착 수량 − 출고 수량(출고 수량 = 요청 수량 전량). 도착 전이면 null.
// 서버 differenceQuantity는 부호가 반대(요청 - 도착)라 쓰지 않음(shared/api SalesOrderLine 주석)
export const differenceOf = (line: SalesOrderLine) => (line.receivedQuantity === null ? null : line.receivedQuantity - line.orderedQuantity)

// 재고 부족 줄 — 출고 창고 가용 재고 < 요청 수량(화면을 연 때 값, 최종 판단은 서버가 승인 직전에 다시 함 — 화면 명세 SO-02).
// ShortageTable 한 줄 모양으로 바꿔 둠 — SO-03 출고의 409 details.items(sku, requestedQuantity, availableQuantity)와 같은 표.
// 가용 재고가 null(서버가 아직 못 줌, 신다솔 ⑯)인 줄은 부족을 모르니 넣지 않음: 버튼을 막지 않고 승인, 출고 409가 서버 판단을 알려 줌
export type ShortageRow = { sku: string; itemName: string; requestedQuantity: number; availableQuantity: number }

export const shortageRowsOf = (lines: readonly SalesOrderLine[]): ShortageRow[] =>
    lines.flatMap((line) =>
        line.availableQuantity !== null && line.availableQuantity < line.orderedQuantity
            ? [{ sku: line.sku, itemName: line.itemName, requestedQuantity: line.orderedQuantity, availableQuantity: line.availableQuantity }]
            : [],
    )

// 처리 모달이 보이는 주문 요약 — 번호, 품목 수, 총 금액. 목록 줄(SalesOrderRow)은 그대로 맞고, 상세는 summaryOf로 만듦(#62 —
// 행 메뉴에서 연 모달은 상세를 받지 않고 목록 줄 값으로 그림)
export type OrderSummary = Pick<SalesOrderRow, 'soNumber' | 'lineCount' | 'totalAmount'>

export const summaryOf = (order: SalesOrderDetail): OrderSummary => ({
    soNumber: order.soNumber,
    lineCount: order.lines.length,
    totalAmount: order.totalAmount,
})

// 처리 모달의 대상 줄(승인, 취소 확인 모달과 거절 모달 안내 첫 줄이 같이 씀) — 예: 'SO-2026-0004 (서울 강남지점) 1개 품목, 총 ₩255,000'.
// 가운뎃점 대신 괄호와 쉼표(12/10 박성현 결정). 금액 안에 쉼표가 있어 항목을 쉼표로만 나누면 헷갈려서 지점은 괄호로 묶음.
// 목록 줄에 지점이나 금액이 없으면(확인 대기, 신다솔 ⑫) 그 부분만 뺌: 'SO-2026-0004 1개 품목'
export const orderSummaryLine = (order: OrderSummary, branchLabel: string | undefined) => {
    const branch = branchLabel ? ` (${branchLabel})` : ''
    const amount = order.totalAmount === undefined ? '' : `, 총 ₩${formatNumber(order.totalAmount)}`
    return `${order.soNumber}${branch} ${order.lineCount}개 품목${amount}`
}

// 409 STOCK_INSUFFICIENT의 details.items를 부족 표 줄로. 부품명은 details에 없어 주문 품목에서 찾음(없으면 SKU).
// 승인(SO-02), 출고(SO-03) 409 뒤 상세를 다시 받지 못했을 때만 씀(12/9 SO-02 설계 결정 1, SO-03 설계 결정 ④: 띠는 다시 받은 상세로 그리는 게 먼저)
export function shortageRowsFromDetails(details: unknown, lines: readonly SalesOrderLine[]): ShortageRow[] {
    const items = (details as Partial<StockInsufficientDetails> | null)?.items
    if (!Array.isArray(items)) return [] // 모양이 다르면(상세 명세 대기) 띠 없이 토스트만
    return items.map((item) => ({
        sku: item.sku,
        itemName: lines.find((line) => line.sku === item.sku)?.itemName ?? item.sku,
        requestedQuantity: item.requestedQuantity,
        availableQuantity: item.availableQuantity,
    }))
}
