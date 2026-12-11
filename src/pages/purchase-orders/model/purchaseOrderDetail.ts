// PO-03 구매 상세 표시 계산. 화면(ui)은 여기서 만든 값만 그림
import { useWarehouseOptions, type PurchaseOrderDetail } from '@/shared/api'

// 납품 창고 이름: 상세에 코드만 와서 창고 선택지(활성)에서 찾음. 못 찾으면(비활성 창고, 받기 전이나 실패) undefined라 화면이 코드를 씀
// (설계 5장 ⑨). 주문 정보 카드와 입고 모달이 같이 씀
export function useWarehouseName(warehouseCode: string) {
    const warehouses = useWarehouseOptions()
    return warehouses.data?.find((w) => w.warehouseCode === warehouseCode)?.name
}

const DAY_MS = 24 * 60 * 60 * 1000

// 지연 일수: 확정이고 도착 예정일이 서울 오늘보다 앞서면 며칠 지났는지, 아니면 0.
// 목록 줄 delayed(서버 계산)와 같은 기준(오늘이면 지연 아님, AC-13). 상세 응답에는 delayed 칸이 없어 화면이 셈.
// 날짜만 빼려고 둘 다 UTC 자정으로 읽음(시간대, 서머타임과 상관없음)
export function delayedDaysOf(order: Pick<PurchaseOrderDetail, 'status' | 'expectedArrivalDate'>, today: string) {
    const expected = order.expectedArrivalDate
    if (order.status !== 'CONFIRMED' || !expected || expected >= today) return 0
    return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${expected}T00:00:00Z`)) / DAY_MS)
}
