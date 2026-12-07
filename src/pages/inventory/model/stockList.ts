// IV-01 목록 조건 · 상태 표시 — 화면 파일 맨 위 상수(useListParams는 렌더마다 같은 객체를 받아야 함)
import { STOCK_SORT_FIELDS, STOCK_STATUSES, type StockStatus } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

// 주소 이름 = API 파라미터 이름(keyword · warehouseCodes · status) — 주소 값을 그대로 요청에 넣음
export const STOCK_LIST = {
    filters: { keyword: 'text', warehouseCodes: 'multi', status: STOCK_STATUSES },
    sortFields: STOCK_SORT_FIELDS,
    defaultSort: { sortBy: 'itemName', direction: 'ASC' }, // 화면 명세 IV-01 '기본 부품명 오름차순'
} as const satisfies ListConfig<
    { keyword: 'text'; warehouseCodes: 'multi'; status: typeof STOCK_STATUSES },
    (typeof STOCK_SORT_FIELDS)[number]
>

// 상태 이름은 화면 명세 IV-01 상태 판정(없음 · 부족 · 과잉 · 정상). 표에서 정상은 비워 둠(Figma — 문제 있는 행만 눈에 띄게)
export const STOCK_STATUS_LABEL: Record<StockStatus, string> = { OUT: '없음', SHORTAGE: '부족', NORMAL: '정상', EXCESS: '과잉' }
export const STOCK_STATUS_TONE: Record<StockStatus, StatusTone | null> = {
    OUT: 'danger',
    SHORTAGE: 'warning',
    NORMAL: null,
    EXCESS: 'default',
}

// 상태 필터 칸 — 위험한 순(없음 → 부족 → 정상 → 과잉, 서버 상태 정렬과 같은 순)
export const STOCK_STATUS_OPTIONS: readonly SelectOption<StockStatus>[] = STOCK_STATUSES.map((value) => ({
    value,
    label: STOCK_STATUS_LABEL[value],
}))
