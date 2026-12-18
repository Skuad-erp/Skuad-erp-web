// 구매, 판매 대시보드 목이 같이 쓰는 계산. 서버 대시보드와 같은 규칙
const DAY_MS = 24 * 60 * 60 * 1000

// 품목 요약. 첫 줄은 줄 번호가 가장 작은 줄(서버와 같음)
export function itemSummaryOf(lines: readonly { lineNo: number; itemName: string }[]) {
    if (lines.length === 0) return '품목 없음'
    const first = lines.reduce((a, b) => (b.lineNo < a.lineNo ? b : a))
    return lines.length === 1 ? first.itemName : `${first.itemName} 외 ${lines.length - 1}건`
}

// 지연 일수. 날짜만 빼려고 둘 다 UTC 자정으로 읽음
export const delayDaysOf = (date: string, today: string) =>
    Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / DAY_MS)
