// IV-01 목록 조건과 상태 표시(useListParams에 렌더마다 같은 객체를 넘기려고 모듈 상수로 둠)
import { STOCK_SORT_FIELDS, STOCK_STATUSES, type StockStatus } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 주소 이름을 API 파라미터 이름과 같게 둬서 주소 값을 그대로 요청에 넣음
export const STOCK_LIST = {
    filters: { keyword: 'text', warehouseCodes: 'multi', status: STOCK_STATUSES },
    sortFields: STOCK_SORT_FIELDS,
    defaultSort: { sort: 'name', direction: 'asc' }, // 기본: 부품명 오름차순
} as const satisfies ListConfig<
    { keyword: 'text'; warehouseCodes: 'multi'; status: typeof STOCK_STATUSES },
    (typeof STOCK_SORT_FIELDS)[number]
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
