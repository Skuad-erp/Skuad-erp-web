// IV-01 목록 조건과 상태 표시(useListParams에 렌더마다 같은 객체를 넘기려고 모듈 상수로 둠)
import { STOCK_STATUSES, type StockSortField, type StockStatus } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 표가 쓰는 정렬. 서버가 받는 safetyRatio(안전재고 대비순)는 안 씀:
// 상태 '없음'이나 '부족'에 안전재고순이 더 정확해서 버튼을 뺌(12/20)
export type StockListSort = Exclude<StockSortField, 'safetyRatio'>

// 주소 이름을 API 파라미터 이름과 같게 둬서 주소 값을 그대로 요청에 넣음
export const STOCK_LIST = {
    filters: { keyword: 'text', warehouseCodes: 'multi', status: STOCK_STATUSES },
    sortFields: ['name', 'sku', 'warehouse', 'currentQuantity', 'safetyStock', 'status', 'lastAdjustedAt'],
    defaultSort: { sort: 'name', direction: 'asc' }, // 기본: 부품명 오름차순
} as const satisfies ListConfig<
    { keyword: 'text'; warehouseCodes: 'multi'; status: typeof STOCK_STATUSES },
    StockListSort
>

// 정상도 글자로 적음(빈칸이면 값 없음으로 읽힐 수 있어서)
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = { OUT: '없음', SHORTAGE: '부족', NORMAL: '정상', EXCESS: '과잉' }
export const STOCK_STATUS_TONE: Record<StockStatus, StatusTone> = {
    OUT: 'danger',
    SHORTAGE: 'warning',
    NORMAL: 'success',
    EXCESS: 'default',
}

// 상태 필터 후보: 위험한 순(서버 상태 정렬과 같음)
export const STOCK_STATUS_OPTIONS: readonly SelectOption<StockStatus>[] = STOCK_STATUSES.map((value) => ({
    value,
    label: STOCK_STATUS_LABEL[value],
    tone: STOCK_STATUS_TONE[value],
}))
