// WH-01 목록 조건. 상태는 기본이 활성이라 주소에 status가 없으면 활성, 주소 값은 INACTIVE와 ALL뿐
import { WAREHOUSE_SORT_FIELDS, WAREHOUSE_TYPES, type WarehouseSortField, type WarehouseStatusFilter } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'
import { WAREHOUSE_TYPE_LABEL } from './warehouseForm'

const STATUS_IN_URL = ['INACTIVE', 'ALL'] as const

export const WAREHOUSE_LIST = {
    filters: { keyword: 'text', type: WAREHOUSE_TYPES, status: STATUS_IN_URL },
    sortFields: WAREHOUSE_SORT_FIELDS,
    defaultSort: { sort: 'code', direction: 'asc' }, // 서버 기본 정렬과 같음
    sizes: [10, 20, 50], // 서버 최대 50
    defaultSize: 20,
} as const satisfies ListConfig<{ keyword: 'text'; type: typeof WAREHOUSE_TYPES; status: typeof STATUS_IN_URL }, WarehouseSortField>

// 주소 값을 서버에 보낼 상태로(없으면 활성)
export const statusFilterOf = (status: (typeof STATUS_IN_URL)[number] | undefined): WarehouseStatusFilter => status ?? 'ACTIVE'

export const WAREHOUSE_TYPE_OPTIONS: readonly SelectOption<(typeof WAREHOUSE_TYPES)[number]>[] = WAREHOUSE_TYPES.map((type) => ({
    value: type,
    label: WAREHOUSE_TYPE_LABEL[type],
}))

// 상태 선택칸 후보. Select의 '전체'는 값 없음이라 화면에서 ALL로 바꿔 씀
export const WAREHOUSE_STATUS_OPTIONS: readonly SelectOption<'ACTIVE' | 'INACTIVE'>[] = [
    { value: 'ACTIVE', label: '활성', tone: 'success' },
    { value: 'INACTIVE', label: '비활성', tone: 'muted' },
]

export const warehouseStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'success' } : { label: '비활성', tone: 'muted' }
