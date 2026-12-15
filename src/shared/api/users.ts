// 사용자(User/Auth). 본인 정보(US-01)는 MY-01이, 관리(목록, 상세, 등록, 수정, 정지, 정지 해제, 비밀번호 초기화, US-02~08)는
// 사용자 관리 화면(US-01~04)이 씀. 칸 이름, 파라미터, 오류 코드는 User/Auth 상세 명세 12/14본. 설계 docs/designs/us-users.md
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { Role, SortDirection } from '@/shared/lib'
import { ApiError, http, type PageData } from './http'
import { waitForRefresh } from './refreshWait'
import { tenancyKeys } from './tenancies'

// 계정 상태 3종(서버 enum 순서). 변경 대기(강제 비밀번호 변경 전), 활성, 정지
export const USER_STATUSES = ['PENDING', 'ACTIVE', 'SUSPENDED'] as const
export type UserStatus = (typeof USER_STATUSES)[number]

// 등록, 수정에서 줄 수 있는 권한: ADMIN 제외 4종(ADMIN은 사번 ADMIN 하나로 고정, 백엔드 요구사항 3.1.3)
export const ASSIGNABLE_ROLES = ['HQ_MANAGER', 'HQ_STAFF', 'BRANCH_MANAGER', 'BRANCH_STAFF'] as const
export type AssignableRole = (typeof ASSIGNABLE_ROLES)[number]

// 사용자 상세: US-01 본인 정보, US-03 상세, US-05 수정 응답 공통(User/Auth 상세 명세 '사용자 상세의 data')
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

// 목록 한 행(US-02 items). 직급, 마지막 로그인 등은 목록에 없어 상세 패널이 상세로 받음
export type UserRow = Pick<UserDetail, 'employeeNumber' | 'name' | 'tenancyCode' | 'role' | 'status' | 'createdAt'>

// 정렬 값(US-02 sort). 화면 주소 값 = 서버 값(재고 목록과 같은 규칙). 소속은 코드 기준 정렬(서버가 소속 이름을 보관하지 않음)
export const USER_SORT_FIELDS = ['employeeNumber', 'name', 'tenancyCode', 'role', 'status', 'createdAt'] as const
export type UserSortField = (typeof USER_SORT_FIELDS)[number]

// 목록 조건. 필터의 '전체'는 칸을 뺌(ALL을 보내지 않음, US-02). 필터를 함께 주면 AND, 검색어는 이름 또는 사번 부분 일치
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

// 등록(US-04) → 201. 새 계정은 발급 방식과 상관없이 PENDING.
// password는 직접 입력(MANUAL)일 때만 넣음. 자동 발급(AUTO)이면 칸을 뺌(명세: 생략 또는 null만 허용)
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

// 수정(US-05): 보낸 칸만 바뀜. 하나도 안 보내면 400. 사번, 비밀번호, 상태는 넣지 않음(보내면 400 REQUEST_INVALID_FORMAT).
// version이 없어 두 관리자가 동시에 고치면 뒤 요청이 이김 → 화면은 바뀐 칸만 보내 다른 칸을 덮어쓰지 않음(설계 2장)
export type UpdateUserBody = {
    name?: string
    position?: string | null // null이면 직급을 지움
    role?: AssignableRole
    tenancyCode?: string
}

// 정지, 정지 해제 결과(US-06, 07). 해제 뒤 상태는 서버가 정함(변경 의무가 남았으면 PENDING)
export type UserStatusResult = {
    employeeNumber: string
    status: UserStatus
    passwordChangeRequired: boolean
}

// 비밀번호 초기화 결과(US-08). 임시 비밀번호는 이 응답에 한 번만 옴
export type PasswordResetResult = UserStatusResult & { temporaryPassword: string }

// 쿼리 키: [도메인, 종류, 조건]. 사용자를 바꾸면 all로 목록, 상세, 본인 정보를 함께 무효화(ADMIN이 본인 이름을 고치면 MY-01도 바뀜).
// me는 비밀번호 변경(AU-02)도 무효화해서 밖으로 내보냄
export const userKeys = {
    all: ['users'] as const,
    me: ['users', 'me'] as const,
    lists: ['users', 'list'] as const,
    list: (params: UserListParams) => ['users', 'list', params] as const,
    detail: (employeeNumber: string) => ['users', 'detail', employeeNumber] as const,
}

// 사번을 경로에 넣으므로 인코딩(주소 ?selected=에 손으로 다른 값을 넣어도 경로가 깨지지 않게, 창고와 같음)
const userPath = (employeeNumber: string) => `/api/users/${encodeURIComponent(employeeNumber)}`

export const usersApi = {
    // signal: 화면을 떠나면 TanStack Query가 요청을 끊음(http.ts가 취소는 실패로 바꾸지 않음)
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

// 응답 없음(http.ts가 status 0)과 503: 서버가 받았는지 모름. 단 503 USER_TENANCY_SERVICE_UNAVAILABLE은 명세상 '반영 안 됨'이 확실해 뺌
// (소속 확인을 못 해 등록, 수정을 하지 않았다는 서버의 답)
const isOutcomeUnknown = (error: unknown) =>
    error instanceof ApiError && (error.status === 0 || (error.status === 503 && error.code !== 'USER_TENANCY_SERVICE_UNAVAILABLE'))

// 본인 정보: ACTIVE만 부를 수 있음(PENDING은 403). PENDING은 가드가 /password/change로 보내 여기까지 오지 않음
export function useMe() {
    return useQuery({ queryKey: userKeys.me, queryFn: ({ signal }) => usersApi.me(signal) })
}

// 사용자 목록(US-01): 조건을 바꾸는 동안 이전 목록을 그대로 보여 줌(다른 목록과 같음)
export function useUsers(params: UserListParams) {
    return useQuery({
        queryKey: userKeys.list(params),
        queryFn: ({ signal }) => usersApi.list(params, signal),
        placeholderData: keepPreviousData,
    })
}

// 사용자 상세(US-03 패널, US-04 수정 모달이 같은 키). 열 때마다 서버 값을 다시 받음(staleTime 0): 수정에 version이 없어 캐시의 옛 값으로
// 양식을 채우면, 그사이 다른 관리자가 바꾼 칸을 '바뀐 칸'으로 잘못 보고 되돌려 보낼 수 있음. 닫혀 있으면(사번 없음) 부르지 않음
export function useUser(employeeNumber: string | null) {
    return useQuery({
        queryKey: userKeys.detail(employeeNumber ?? ''),
        queryFn: ({ signal }) => usersApi.detail(employeeNumber ?? '', signal),
        enabled: employeeNumber !== null,
        staleTime: 0,
    })
}

// 사용자를 바꾸면 사용자 키 전체를 다시 받음(목록, 상세, 본인 정보). 다른 도메인 응답에 든 사용자 이름은 그때 값이라 그대로
function useRefreshUsers() {
    const queryClient = useQueryClient()
    return () => queryClient.invalidateQueries({ queryKey: userKeys.all })
}

// 등록, 수정 공통: 다시 보내지 않음(queryClient 기본값). 성공이면 다시 받을 때까지 기다림(모달은 그동안 '저장 중…').
// 기다림은 3초까지만: 다시 받기가 받는 중에 끊겨 연결을 기다리면 저장 결과(임시 비밀번호 포함)를 붙잡지 않게(refreshWait, PR #105 리뷰).
// networkMode 'always': 오프라인이어도 바로 보내 바로 실패(상태 0, 결과 모름 안내)시킴. 기본값('online')은 연결될 때까지 첫 전송을
// 미뤘다가 연결되면 보내서, 그사이 화면을 떠나면 결과(임시 비밀번호)를 보여 줄 곳 없이 등록이나 초기화가 됨(PR #105 리뷰).
// 처리 요청을 자동으로 다시 보내지 않는다는 규칙(US-08, queryClient 기본값)과 같은 뜻
// 실패는 결과를 모를 때(응답 없음, 소속 확인 503을 뺀 503)와 그 사용자가 없을 때(404)만 다시 받고 기다리지 않음(창고와 같은 이유).
// 400 USER_TENANCY_INVALID는 그새 지점이 비활성이 됐을 수 있어 소속 목록을 다시 받음(소속 칸 선택지에서 빠지게). 그 밖의 400은
// 서버가 받지 않았다고 확정한 답이라 다시 받지 않음(입력값을 둔 채 칸 아래 문구).
// gcTime 0: 이 처리의 요청(직접 입력 비밀번호)과 응답(임시 비밀번호)이 MutationCache에 남지 않게, 화면이 닫히면 바로 지움
// (화면은 열려 있는 동안에도 값을 옮긴 뒤 reset()으로 지움, 설계 2장)
function useUserSave<V, R>(request: (variables: V) => Promise<R>) {
    const queryClient = useQueryClient()
    const refresh = useRefreshUsers()
    return useMutation({
        mutationFn: request,
        networkMode: 'always',
        gcTime: 0,
        onSuccess: () => waitForRefresh(refresh()),
        onError: (error) => {
            if (isOutcomeUnknown(error) || (error instanceof ApiError && error.status === 404)) void refresh()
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

// 정지, 정지 해제, 비밀번호 초기화(행 메뉴와 상세 패널 공용): 성공이든 실패든 다시 받음(처리 요청 공통 규칙 12/2, 실패는 오류 코드와
// 상관없이 서버 문구 토스트 + 상세 재조회). 성공은 기다리고(확인 모달은 그동안 '처리 중…'), 실패는 기다리지 않음(공급사 활성 변경과 같은 이유).
// 성공의 기다림도 3초까지만, 오프라인이면 미루지 않고 바로 실패(등록, 수정과 같은 이유. 초기화의 임시 비밀번호를 잃지 않게)
// 낙관적 업데이트 없음: 해제 뒤 상태는 서버가 정해 화면이 미리 알 수 없음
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

// 초기화는 자동으로 다시 보내지 않음(US-08 '자동 재시도하지 않는다', queryClient 기본값). 응답을 잃으면 관리자가 다시 초기화
// (새 임시 비밀번호). 임시 비밀번호가 캐시에 남지 않게 gcTime 0(등록과 같은 이유)
export function useResetUserPassword() {
    return useUserAction(usersApi.resetPassword, { gcTime: 0 })
}
