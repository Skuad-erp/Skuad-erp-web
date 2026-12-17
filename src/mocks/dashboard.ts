// 대시보드 목(구매, 판매)이 같이 쓰는 계산 — 서버 PurchaseOrderService, SalesOrderService의 대시보드 함수와 같은 규칙
const DAY_MS = 24 * 60 * 60 * 1000

// 품목 요약(서버 formatDashboardItemSummary): 줄이 없으면 '품목 없음', 한 줄이면 부품명, 여러 줄이면 '첫 줄 부품명 외 n건'.
// 첫 줄은 줄 번호가 가장 작은 줄(서버 array_agg ... ORDER BY line_no)
export function itemSummaryOf(lines: readonly { lineNo: number; itemName: string }[]) {
    if (lines.length === 0) return '품목 없음'
    const first = lines.reduce((a, b) => (b.lineNo < a.lineNo ? b : a))
    return lines.length === 1 ? first.itemName : `${first.itemName} 외 ${lines.length - 1}건`
}

// 지연 일수(서버 ChronoUnit.DAYS.between(예정일, 오늘)). 날짜만 빼려고 둘 다 UTC 자정으로 읽음(시간대, 서머타임과 상관없음)
export const delayDaysOf = (date: string, today: string) =>
    Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS)
