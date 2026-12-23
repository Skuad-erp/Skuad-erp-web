// 두 화면 이상이 여는 목록 주소
import { addDays, seoulToday } from './date'

// 최근 7일(오늘 포함) 조정 이력. 대시보드와 재고 조회의 '최근 7일 조정' 상자가 엶
// 실재고 일치(변동 0)는 이력이 없어(FR-AD-03) 목록이 숫자보다 적을 수 있음
export const recentAdjustmentsUrl = () => `/inventory/history?types=ADJUST&startDate=${addDays(seoulToday(), -6)}`
