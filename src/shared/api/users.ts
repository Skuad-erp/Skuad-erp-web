// 사용자: 본인 정보(MY-01)와 사용자 관리(US-01)
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Role, SortDirection } from '@/shared/lib'
import { ApiError, http, isOutcomeUnknown, type PageData } from './http'
import { waitForRefresh } from './refreshWait'
import { tenancyKeys } from './tenancies'

// 계정 상태 3종(서버 enum 순서). 변경 대기(강제 비밀번호 변경 전), 활성, 정지
export const USER_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

// 등록, 수정에서 줄 수 있는 권한. ADMIN은 사번 ADMIN 하나로 고정이라 뺌
export const ASSIGNABLE_ROLES = ['HQ_MANAGER', 'HQ_STAFF', 'BRANCH_MANAGER', 'BRANCH_STAFF'] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

// 사용자 상세: 본인 정보, 상세, 수정 응답 공통
export type UserDetail = {
    employeeNumber: string // 사번
    name: string // 이름
    position: string | null // 직급, 없으면 null
    role: Role // 권한 5종
    tenancyType: 'HQ' | 'BRANCH'
    tenancyCode: string // 소속 코드, 이름은 소속 목록으로 바꿔 표시
    status: UserStatus
    createdAt: string // 가입일 yyyy-MM-dd (서울)
    lastLoginAt: string | null // 마지막 로그인 yyyy-MM-dd HH:mm (서울)
    passwordChangedAt: string | null // 마지막 비밀번호 변경일 yyyy-MM-dd
    passwordChangeRequired: boolean
}

// 목록 한 행. 직급, 마지막 로그인은 목록에 없어 상세로 받음
export type UserRow = Pick<UserDetail, 'employeeNumber' | 'name' | 'tenancyCode' | 'role' | 'status' | 'createdAt'>

// 정렬 값(주소 값 = 서버 값). 소속은 코드 기준 정렬
export const USER_SORT_FIELDS = ['employeeNumber', 'name', 'tenancyCode', 'role', 'status', 'createdAt'] as const
export type UserSortField = (typeof USER_SORT_FIELDS)[number]

// 목록 조건. 필터의 '전체'는 칸을 뺌. 검색어는 이름 또는 사번 부분 일치
export type UserListParams = {
    page: number // 1부터
    size: number // 10, 20, 50
    sort: UserSortField
    direction: SortDirection
    keyword?: string // 최대 100자
    role?: Role
    tenancyCode?: string // 코드 완전 일치
    status?: UserStatus
}

// 등록 본문. password는 직접 입력(MANUAL)일 때만 넣고 자동 발급이면 뺌
export type PasswordIssueType = 'AUTO' | 'MANUAL'
export type CreateUserBody = {
    employeeNumber: string
    name: string
    position: string | null // 빈칸이면 null(직급 없음)
    role: AssignableRole
    tenancyCode: string // 본사 역할은 HQ, 지점 역할은 활성 지점 창고 코드
    passwordIssueType: PasswordIssueType
    password?: string
}

// 등록 결과. temporaryPassword는 자동 발급일 때만 값(한 번만 옴), 직접 입력이면 null
export type CreatedUser = {
    employeeNumber: string
    status: UserStatus
    passwordChangeRequired: boolean
    temporaryPassword: string | null
}

// 수정: 보낸 칸만 바뀜. version이 없어 바뀐 칸만 보내 다른 관리자가 고친 칸을 덮어쓰지 않음
export type UpdateUserBody = {
    name?: string
    position?: string | null // null이면 직급을 지움
    role?: AssignableRole
    tenancyCode?: string
}

// 정지, 정지 해제 결과. 해제 뒤 상태는 서버가 정함(변경 의무가 남았으면 PENDING)
export type UserStatusResult = {
    employeeNumber: string
    status: UserStatus
    passwordChangeRequired: boolean
}

// 비밀번호 초기화 결과. 임시 비밀번호는 이 응답에 한 번만 옴
export type PasswordResetResult = UserStatusResult & { temporaryPassword: string }

// 사용자를 바꾸면 all로 목록, 상세, 본인 정보를 함께 무효화(ADMIN이 자기 이름을 고칠 수 있어서)
export const userKeys = {
    all: ['users'] as const,
    me: ['users', 'me'] as const,
    lists: ['users', 'list'] as const,
    list: (params: UserListParams) => ['users', 'list', params] as const,
    detail: (employeeNumber: string) => ['users', 'detail', employeeNumber] as const,
}

// 사번을 경로에 넣으므로 인코딩(주소에 손으로 넣은 값이어도 경로가 깨지지 않게)
const userPath = (employeeNumber: string) => `/api/users/${encodeURIComponent(employeeNumber)}`

export const usersApi = {
    // signal: 화면을 떠나면 요청을 끊음
    me: (signal?: AbortSignal) => http.get<UserDetail>('/api/users/me', { signal }).then((res) => res.data),
    list: (params: UserListParams, signal?: AbortSignal) =>
        http.get<PageData<UserRow>>('/api/users', { params, signal }).then((res) => res.data),
    detail: (employeeNumber: string, signal?: AbortSignal) =>
        http.get<UserDetail>(userPath(employeeNumber), { signal }).then((res) => res.data),
    create: (body: CreateUserBody) => http.post<CreatedUser>('/api/users', body).then((res) => res.data),
    update: ({ employeeNumber, body }: { employeeNumber: string; body: UpdateUserBody }) =>
        http.patch<UserDetail>(userPath(employeeNumber), body).then((res) => res.data),
    // 정지, 해제, 초기화는 본문 없음
    suspend: (employeeNumber: string) => http.post<UserStatusResult>(`${userPath(employeeNumber)}/suspend`).then((res) => res.data),
    resume: (employeeNumber: string) => http.post<UserStatusResult>(`${userPath(employeeNumber)}/resume`).then((res) => res.data),
    resetPassword: (employeeNumber: string) =>
        http.post<PasswordResetResult>(`${userPath(employeeNumber)}/password-reset`).then((res) => res.data),
}

// 소속 확인 503은 반영 안 된 것이 확실해 결과 모름에서 뺌
const USER_NOT_APPLIED = ['USER_TENANCY_SERVICE_UNAVAILABLE']

// 본인 정보: ACTIVE만 부를 수 있음(PENDING은 가드가 먼저 막음)
// 계정 블록처럼 모든 화면에 붙는 곳은 throwOnError false를 넘겨 403이어도 화면을 CM-01로 바꾸지 않음
export function useMe(options: { throwOnError?: false } = {}) {
    return useQuery({ queryKey: userKeys.me, queryFn: ({ signal }) => usersApi.me(signal), ...options })
}

// 조건을 바꾸는 동안 이전 목록을 보여 줌
export function useUsers(params: UserListParams) {
    return useQuery({
        queryKey: userKeys.list(params),
        queryFn: ({ signal }) => usersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 사용자 상세. 열 때마다 새로 받음(staleTime 0): version이 없어 옛 값으로 채우면 남이 바꾼 칸을 되돌릴 수 있음
export function useUser(employeeNumber: string | null) {
    return useQuery({
        queryKey: userKeys.detail(employeeNumber ?? ''),
        queryFn: ({ signal }) => usersApi.detail(employeeNumber ?? '', signal),
        enabled: employeeNumber !== null,
        staleTime: 0,
    })
}

// 사용자 키 전체를 다시 받음. 다른 도메인에 든 사용자 이름은 그때 값이라 그대로
function useRefreshUsers() {
    const queryClient = useQueryClient()
    return () => queryClient.invalidateQueries({ queryKey: userKeys.all })
}

// 등록, 수정 공통. 성공이면 다시 받기를 3초까지 기다림. 'always'라 오프라인이면 미루지 않고 바로 실패(임시 비밀번호를 잃지 않게).
// 결과 모름, 404면 다시 받고, 소속 400이면 지점이 비활성됐을 수 있어 소속 목록도 다시 받음.
// gcTime 0: 직접 입력 비밀번호와 임시 비밀번호가 MutationCache에 남지 않게
function useUserSave<V, R>(request: (variables: V) => Promise<R>) {
    const queryClient = useQueryClient()
    const refresh = useRefreshUsers()
    return useMutation({
        mutationFn: request,
        networkMode: 'always',
        gcTime: 0,
        onSuccess: () => waitForRefresh(refresh()),
        onError: (error) => {
            if (isOutcomeUnknown(error, USER_NOT_APPLIED) || (error instanceof ApiError && error.status === 404)) void refresh()
            if (error instanceof ApiError && error.code === 'USER_TENANCY_INVALID') void queryClient.invalidateQueries({ queryKey: tenancyKeys.all })
        },
    })
}

export function useCreateUser() {
    return useUserSave(usersApi.create)
}

export function useUpdateUser() {
    return useUserSave(usersApi.update)
}

// 정지, 정지 해제, 비밀번호 초기화: 성공이든 실패든 다시 받음. 성공만 3초까지 기다림
function useUserAction<R>(request: (employeeNumber: string) => Promise<R>, options: { gcTime?: number } = {}) {
    const refresh = useRefreshUsers()
    return useMutation({
        mutationFn: request,
        networkMode: 'always',
        ...options,
        onSuccess: () => waitForRefresh(refresh()),
        onError: () => void refresh(),
    })
}

export function useSuspendUser() {
    return useUserAction(usersApi.suspend)
}

export function useResumeUser() {
    return useUserAction(usersApi.resume)
}

// 임시 비밀번호가 캐시에 남지 않게 gcTime 0
export function useResetUserPassword() {
    return useUserAction(usersApi.resetPassword, { gcTime: 0 })
}
