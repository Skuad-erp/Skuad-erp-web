// US-01 목록 조건. 검색(이름, 사번), 권한, 소속, 상태 필터와 정렬(사번, 이름, 소속, 권한, 상태, 가입일, US-02).
// 필터의 '전체'는 주소와 요청에서 뺌(ALL 금지). 기본 정렬은 서버 기본과 같은 사번 오름차순, 페이지 10/20/50(기본 20)
import { USER_SORT_FIELDS, USER_STATUSES, type UserSortField, type UserStatus } from '@/shared/api'
import { ALL_ROLES, ROLE_LABEL, type ListConfig, type Role } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

export const USER_LIST = {
    // 소속은 코드가 정해져 있지 않아(지점이 늘고 줄어듦) 자유 값. 없는 코드는 서버가 빈 결과로 줌(US-02)
    filters: { keyword: 'text', role: ALL_ROLES, tenancyCode: 'text', status: USER_STATUSES },
    sortFields: USER_SORT_FIELDS,
    defaultSort: { sort: 'employeeNumber', direction: 'asc' },
    sizes: [10, 20, 50],
    defaultSize: 20,
} as const satisfies ListConfig<
    { keyword: 'text'; role: typeof ALL_ROLES; tenancyCode: 'text'; status: typeof USER_STATUSES },
    UserSortField
>

// 상태 표시: 활성은 기본, 변경 대기는 주의, 정지는 위험(US-03 정지 배지가 danger, 설계 8장 상태 4종).
// Figma US-01 색은 12/15 커넥터 접근 거부로 대조 못 함(설계 문서 머리말)
export const USER_STATUS_VIEW: Record<UserStatus, { label: string; tone: StatusTone }> = {
    PENDING: { label: '변경 대기', tone: 'warning' },
    ACTIVE: { label: '활성', tone: 'default' },
    SUSPENDED: { label: '정지', tone: 'danger' },
}

// 필터 선택칸 후보(맨 위 '전체'는 Select가 붙임). 권한은 5종 모두(ADMIN 포함, FR '사용자 필터')
export const USER_ROLE_OPTIONS: readonly SelectOption<Role>[] = ALL_ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] }))

export const USER_STATUS_OPTIONS: readonly SelectOption<UserStatus>[] = USER_STATUSES.map((status) => ({
    value: status,
    ...USER_STATUS_VIEW[status],
}))
