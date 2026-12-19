// PO-04 목록 조건. 검색, 필터, 정렬이 없음(서버가 코드 오름차순 고정)
// 정렬은 useListParams가 요구해서 하나만 둠, API에는 보내지 않음
import type { ListConfig } from '@/shared/lib'
import type { StatusTone } from '@/shared/ui'

export const VENDOR_LIST = {
    filters: {},
    sortFields: ['vendorCode'],
    defaultSort: { sort: 'vendorCode', direction: 'asc' },
    sizes: [10, 20, 50], // 서버 허용값
    defaultSize: 20,
} as const satisfies ListConfig<Record<never, never>, 'vendorCode'>

export const vendorStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'success' } : { label: '비활성', tone: 'muted' }
