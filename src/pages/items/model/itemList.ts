// IM-01 목록 조건. 검색(부품명, SKU), 분류, 상태 필터와 정렬(화면 명세 IM-01, IT-API-02). 설계 docs/designs/im-items.md 2장.
// 상태는 기본이 활성(명세)이라 주소에 status가 없으면 활성. 주소 값은 비활성 INACTIVE, 전체 ALL뿐(WH-01 결정 A와 같은 규칙:
// 같은 조건이 늘 같은 주소, [초기화]하면 활성으로). 분류는 분류 목록 값 그대로(서버가 정확히 일치로 찾음)
import { ITEM_SORT_FIELDS, type ItemSortField, type ItemStatusFilter } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

const STATUS_IN_URL = ['INACTIVE', 'ALL'] as const

export const ITEM_LIST = {
    filters: { keyword: 'text', category: 'text', status: STATUS_IN_URL },
    sortFields: ITEM_SORT_FIELDS,
    defaultSort: { sort: 'name', direction: 'asc' }, // 서버 기본 정렬과 같은 부품명 오름차순(명세 IM-01)
    sizes: [10, 20, 50], // 서버 최대 50(IT-API-02)
    defaultSize: 20,
} as const satisfies ListConfig<{ keyword: 'text'; category: 'text'; status: typeof STATUS_IN_URL }, ItemSortField>

// 주소 값 → 서버에 보낼 상태(없으면 기본 활성)
export const statusFilterOf = (status: (typeof STATUS_IN_URL)[number] | undefined): ItemStatusFilter => status ?? 'ACTIVE'

// 상태 선택칸 후보. 필터 줄 Select는 맨 위 '전체'를 값 없음(undefined)으로 주므로, 화면에서 전체 ↔ ALL, 활성 ↔ 주소에서 뺌으로 바꿔 씀
export const ITEM_STATUS_OPTIONS: readonly SelectOption<'ACTIVE' | 'INACTIVE'>[] = [
    { value: 'ACTIVE', label: '활성', tone: 'default' },
    { value: 'INACTIVE', label: '비활성', tone: 'muted' },
]

// 상태 열: 활성은 기본, 비활성은 회색(창고, 공급사 목록과 같음)
export const itemStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'default' } : { label: '비활성', tone: 'muted' }
