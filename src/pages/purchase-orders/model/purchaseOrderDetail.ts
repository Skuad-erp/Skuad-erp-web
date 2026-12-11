// PO-03 구매 상세 표시 계산. 화면(ui)은 여기서 만든 값만 그림
import type { PurchaseOrderDetail } from '@/shared/api'

const DAY_MS = 24 * 60 * 60 * 1000

// 지연 일수: 확정이고 도착 예정일이 서울 오늘보다 앞서면 며칠 지났는지, 아니면 0.
// 목록 줄 delayed(서버 계산)와 같은 기준(오늘이면 지연 아님, AC-13). 상세 응답에는 delayed 칸이 없어 화면이 셈.
// 날짜만 빼려고 둘 다 UTC 자정으로 읽음(시간대, 서머타임과 상관없음)
export function delayedDaysOf(order: Pick<PurchaseOrderDetail, 'status' | 'expectedArrivalDate'>, today: string) {
    const expected = order.expectedArrivalDate
    if (order.status !== 'CONFIRMED' || !expected || expected >= today) return 0
    return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${expected}T00:00:00Z`)) / DAY_MS)
}
