// SO-02 발주 상세 표시 — 사유 이름 · 날짜 · 담당자 · 수량 묶음 · 부족 줄. 화면(ui)은 여기서 만든 글자만 그림
import type {
    SalesOrderDetail,
    SalesOrderDifferenceReason,
    SalesOrderLine,
    SalesOrderPerson,
    SalesOrderRejectReason,
    SalesOrderUrgency,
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

// 담당자 보조 글자 — '사번 · 직급'(Figma "BR003 · 주임"), 직급이 없으면 사번만
export const personMeta = (person: SalesOrderPerson) => [person.employeeNumber, person.position].filter(Boolean).join(' · ')

export const totalAmountOf = (order: Pick<SalesOrderDetail, 'lines'>) =>
    order.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0)

// 단위별 합계 — 'EA 30' · 단위가 섞이면 'EA 30 · L 10'(공통 규칙 '총 수량 표기': 다른 단위를 더하지 않음). 처음 나온 단위 순서
export function quantityByUnit(lines: readonly SalesOrderLine[], pick: (line: SalesOrderLine) => number) {
    const totals = new Map<string, number>()
    for (const line of lines) totals.set(line.unit, (totals.get(line.unit) ?? 0) + pick(line))
    return [...totals].map(([unit, total]) => `${unit} ${formatNumber(total)}`).join(' · ')
}

// 도착 차이 — 도착 수량 − 출고 수량(출고 수량 = 요청 수량 전량). 도착 전이면 null
export const differenceOf = (line: SalesOrderLine) => (line.receivedQuantity === null ? null : line.receivedQuantity - line.quantity)

// 재고 부족 줄 — 출고 창고 가용 재고 < 요청 수량(화면을 연 때 값, 최종 판단은 서버가 승인 직전에 다시 함 — 화면 명세 SO-02).
// ShortageTable 한 줄 모양으로 바꿔 둠 — SO-03 출고의 409 details.items(sku · requestedQuantity · availableQuantity)와 같은 표
export type ShortageRow = { sku: string; itemName: string; requestedQuantity: number; availableQuantity: number }

export const shortageRowsOf = (lines: readonly SalesOrderLine[]): ShortageRow[] =>
    lines
        .filter((line) => line.availableQuantity < line.quantity)
        .map((line) => ({ sku: line.sku, itemName: line.itemName, requestedQuantity: line.quantity, availableQuantity: line.availableQuantity }))
