// PO-04 목록 조건. 검색, 필터가 없고(12/2) 서버가 코드 오름차순으로 고정해 정렬 파라미터도 없음.
// useListParams가 정렬 칸을 요구해 코드 오름차순 하나만 둠: 표에 정렬 단추가 없어 바뀌지 않고 API에도 보내지 않음
import type { ListConfig } from '@/shared/lib'
import type { StatusTone } from '@/shared/ui'

export const VENDOR_LIST = {
    filters: {},
    sortFields: ['vendorCode'],
    defaultSort: { sort: 'vendorCode', direction: 'asc' },
    sizes: [10, 20, 50], // 서버 허용값(VendorListRequest)
    defaultSize: 20,
} as const satisfies ListConfig<Record<never, never>, 'vendorCode'>

// 상태 열: 활성은 기본, 비활성은 회색(설계 8장 상태 4종의 기본, 비활성)
export const vendorStatusOf = (active: boolean): { label: string; tone: StatusTone } =>
    active ? { label: '활성', tone: 'default' } : { label: '비활성', tone: 'muted' }
