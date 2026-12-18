// US-01 목록 조건. 기본 정렬은 서버 기본과 같은 사번 오름차순
import { USER_SORT_FIELDS, USER_STATUSES, type UserSortField, type UserStatus } from '@/shared/api'
import { ALL_ROLES, ROLE_LABEL, type ListConfig, type Role } from '@/shared/lib'
import type { SelectOption, StatusTone } from '@/shared/ui'

export const USER_LIST = {
    // 소속은 지점이 늘고 줄어 자유 값. 없는 코드는 서버가 빈 결과로 줌
    filters: { keyword: 'text', role: ALL_ROLES, tenancyCode: 'text', status: USER_STATUSES },
    sortFields: USER_SORT_FIELDS,
    defaultSort: { sort: 'employeeNumber', direction: 'asc' },
    sizes: [10, 20, 50],
    defaultSize: 20,
} as const satisfies ListConfig<
    { keyword: 'text'; role: typeof ALL_ROLES; tenancyCode: 'text'; status: typeof USER_STATUSES },
    UserSortField
>

export const USER_STATUS_VIEW: Record<UserStatus, { label: string; tone: StatusTone }> = {
    PENDING: { label: '변경 대기', tone: 'warning' },
    ACTIVE: { label: '활성', tone: 'default' },
    SUSPENDED: { label: '정지', tone: 'danger' },
}

// 필터 후보(맨 위 '전체'는 Select가 붙임). 권한은 ADMIN 포함 5종
export const USER_ROLE_OPTIONS: readonly SelectOption<Role>[] = ALL_ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] }))

export const USER_STATUS_OPTIONS: readonly SelectOption<UserStatus>[] = USER_STATUSES.map((status) => ({
    value: status,
    ...USER_STATUS_VIEW[status],
}))
