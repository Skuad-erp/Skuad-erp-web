// WH-01 목록 조건. 검색(창고명, 코드), 유형, 상태 필터와 정렬(코드, 창고명, 유형, 상태 — FR-WH-02).
// 상태는 기본이 활성(FR-WH-02)이라 주소에 status가 없으면 활성. 주소 값은 비활성 INACTIVE, 전체 ALL뿐(#97 결정 A) —
// 기본값을 주소에서 빼는 다른 조건과 같은 규칙(같은 조건이 늘 같은 주소, [초기화]하면 활성으로)
import { WAREHOUSE_SORT_FIELDS, WAREHOUSE_TYPES, type WarehouseSortField, type WarehouseStatusFilter } from '@/shared/api'
import type { ListConfig } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'
import { WAREHOUSE_TYPE_LABEL } from './warehouseForm'

const STATUS_IN_URL = ['INACTIVE', 'ALL'] as const

export const WAREHOUSE_LIST = {
    filters: { keyword: 'text', type: WAREHOUSE_TYPES, status: STATUS_IN_URL },
    sortFields: WAREHOUSE_SORT_FIELDS,
    defaultSort: { sort: 'warehouseCode', direction: 'asc' }, // 명세에 기본 정렬이 없어 코드 오름차순(가정, 설계 2장)
    sizes: [10, 20, 50], // 서버 최대 50(WH-API-02)
    defaultSize: 20,
} as const satisfies ListConfig<{ keyword: 'text'; type: typeof WAREHOUSE_TYPES; status: typeof STATUS_IN_URL }, WarehouseSortField>

// 주소 값 → 서버에 보낼 상태(없으면 기본 활성)
export const statusFilterOf = (status: (typeof STATUS_IN_URL)[number] | undefined): WarehouseStatusFilter => status ?? 'ACTIVE'

export const WAREHOUSE_TYPE_OPTIONS: readonly SelectOption<(typeof WAREHOUSE_TYPES)[number]>[] = WAREHOUSE_TYPES.map((type) => ({
    value: type,
    label: WAREHOUSE_TYPE_LABEL[type],
}))

// 상태 선택칸 후보. 필터 줄 Select는 맨 위 '전체'를 값 없음(undefined)으로 주므로, 화면에서 전체 ↔ ALL, 활성 ↔ 주소에서 뺌으로 바꿔 씀
export const WAREHOUSE_STATUS_OPTIONS: readonly SelectOption<'ACTIVE' | 'INACTIVE'>[] = [
    { value: 'ACTIVE', label: '활성', tone: 'default' },
    { value: 'INACTIVE', label: '비활성', tone: 'muted' },
]

// 상태 열: 활성은 기본, 비활성은 회색(설계 8장 상태 4종의 기본, 비활성, 공급사 목록과 같음)
export const warehouseStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'default' } : { label: '비활성', tone: 'muted' }
