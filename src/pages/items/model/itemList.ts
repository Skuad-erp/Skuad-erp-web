// IM-01 목록 조건. 상태는 기본이 활성이라 주소에 없으면 활성, 주소 값은 INACTIVE와 ALL뿐
// 분류는 분류 목록 값 그대로(서버가 정확히 일치로 찾음)
import { ITEM_SORT_FIELDS, type ItemSortField, type ItemStatusFilter } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

const STATUS_IN_URL = ['INACTIVE', 'ALL'] as const

export const ITEM_LIST = {
    filters: { keyword: 'text', category: 'text', status: STATUS_IN_URL },
    sortFields: ITEM_SORT_FIELDS,
    defaultSort: { sort: 'name', direction: 'asc' }, // 서버 기본 정렬과 같은 부품명 오름차순
    sizes: [10, 20, 50], // 서버 최대 50
    defaultSize: 20,
} as const satisfies ListConfig<{ keyword: 'text'; category: 'text'; status: typeof STATUS_IN_URL }, ItemSortField>

// 주소 값 → 서버에 보낼 상태(없으면 기본 활성)
export const statusFilterOf = (status: (typeof STATUS_IN_URL)[number] | undefined): ItemStatusFilter => status ?? 'ACTIVE'

// 상태 후보. Select의 '전체'(undefined)는 ALL로, 활성은 주소에서 빼는 값으로 바꿔 씀
export const ITEM_STATUS_OPTIONS: readonly SelectOption<'ACTIVE' | 'INACTIVE'>[] = [
    { value: 'ACTIVE', label: '활성', tone: 'success' },
    { value: 'INACTIVE', label: '비활성', tone: 'muted' },
]

// 상태 열: 활성은 기본, 비활성은 회색
export const itemStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'success' } : { label: '비활성', tone: 'muted' }
