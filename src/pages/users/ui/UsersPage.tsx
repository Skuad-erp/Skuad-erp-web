// US-01 사용자 목록(ADMIN). 설계 docs/designs/us-users.md 2장. 위쪽 숫자 상자 없음(12/1).
// 검색(이름, 사번), 권한, 소속, 상태 필터와 여섯 열 정렬. 줄을 누르거나 행 메뉴 '상세'를 고르면 주소 ?selected=사번으로 오른쪽 상세 패널(US-03).
// 정지, 정지 해제, 비밀번호 초기화는 행 메뉴와 패널이 같은 확인 모달(UserActionDialogs). 추가(머리 버튼)와 수정(패널 [정보 수정])은
// UserFormModal(US-02, 04). 행 메뉴에는 정보 수정이 없음(화면 명세 US-01 '정보 수정은 상세 패널 아래')
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router'
import { IconBuilding, IconCircleCheck, IconPlus, IconRestore, IconShield } from '@tabler/icons-react'
import { useTenancies, useUsers, userKeys, type UserRow, type UserSortField } from '@/shared/api'
import { ROLE_LABEL, useLastPageFallback, useListParams } from '@/shared/lib'
import { Button, DataTable, RowMenu, SearchInput, Select, StatusDot, type Column, type RowMenuItem } from '@/shared/ui'
import { USER_LIST, USER_ROLE_OPTIONS, USER_STATUS_OPTIONS, USER_STATUS_VIEW } from '../model/userList'
import { UserActionDialogs, type UserAction, type UserActionKind } from './UserActionDialogs'
import { UserDetailPanel } from './UserDetailPanel'
import { UserFormModal, type UserFormTarget } from './UserFormModal'

export function UsersPage() {
    const list = useListParams(USER_LIST)
    const { keyword, role, status } = list.params
    const queryClient = useQueryClient()

    // 소속: 표는 비활성 지점까지 이름으로 바꿈(폐점 지점 소속도 이름, 화면 명세 US-01), 필터 선택지는 본사와 활성 지점만(FR '사용자 필터').
    // 이름 바꾸기 규칙은 useTenancyName과 같음(불러오는 중 빈칸, 처음 불러오기가 실패하면 "—"). 칸마다 훅을 부를 수 없어 여기서 한 번
    const allTenancies = useTenancies({ includeInactive: true })
    const activeTenancies = useTenancies({ includeInactive: false })
    const tenancyName = (code: string) => allTenancies.data?.find((t) => t.code === code)?.name ?? (allTenancies.isPending ? '' : '—')
    // 주소의 소속 코드가 선택지에 없으면(손으로 고침, 그사이 폐점) 선택지를 받은 뒤엔 조건에서 뺌: 칸은 '전체'인데 목록만 걸러지지 않게.
    // 받기 전이나 실패면 주소 값 그대로 보내고 그 코드를 임시 선택지로 보임(공급사 필터 PR #54 리뷰, SO-01 지점 필터와 같은 규칙, PR #105 리뷰)
    const urlTenancyCode = list.params.tenancyCode
    const tenancyOptions = activeTenancies.data
        ? activeTenancies.data.map((t) => ({ value: t.code, label: t.name }))
        : urlTenancyCode
          ? [{ value: urlTenancyCode, label: urlTenancyCode }]
          : []
    const tenancyCode =
        activeTenancies.data && urlTenancyCode && !activeTenancies.data.some((t) => t.code === urlTenancyCode) ? undefined : urlTenancyCode
    const users = useUsers({ ...list.params, tenancyCode })
    useLastPageFallback(list, users)

    // 고른 사용자: 주소 ?selected=사번(설계 2장). IV-01과 달리 처음엔 아무도 고르지 않음(정할 것 A, 화면 명세 '줄을 누르면 패널').
    // 다른 조건(검색, 필터, 페이지)은 그대로, history는 replace(뒤로 가기에 고른 줄마다 쌓이지 않게, IV-01과 같음)
    const [searchParams, setSearchParams] = useSearchParams()
    const selected = searchParams.get('selected')
    const setSelected = (employeeNumber: string | null) =>
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev)
                if (employeeNumber === null) next.delete('selected')
                else next.set('selected', employeeNumber)
                return next
            },
            { replace: true },
        )
    const select = (row: UserRow) => setSelected(row.employeeNumber)

    // 정지, 정지 해제, 비밀번호 초기화: 확인 모달에 넘길 대상(행 메뉴는 목록 줄, 패널은 상세의 값)
    const [action, setAction] = useState<UserAction | null>(null)
    const ask = (kind: UserActionKind, user: { employeeNumber: string; name: string }) =>
        setAction({ kind, employeeNumber: user.employeeNumber, name: user.name })

    // 추가, 수정 모달: 열 때마다 key를 바꿔 새로 만들고(입력 버림), 닫아도 남겨 둠(닫힐 때 커서가 연 버튼으로 돌아가게, 창고와 같음)
    const [form, setForm] = useState<{ key: number; open: boolean; target: UserFormTarget } | null>(null)
    const openForm = (target: UserFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 행 메뉴: 상세 / 구분선 / 비밀번호 초기화, 정지(빨강). 정지 계정은 정지 대신 정지 해제(화면 명세 US-01).
    // 본인 줄(= ADMIN 줄, 패널과 같은 기준)은 상세만
    const menuItems = (row: UserRow): RowMenuItem[] => {
        const detail: RowMenuItem = { label: '상세', onSelect: () => select(row) }
        if (row.role === 'ADMIN') return [detail]
        return [
            detail,
            { label: '비밀번호 초기화', dividerBefore: true, onSelect: () => ask('reset', row) },
            row.status === 'SUSPENDED'
                ? { label: '정지 해제', onSelect: () => ask('resume', row) }
                : { label: '정지', danger: true, onSelect: () => ask('suspend', row) },
        ]
    }

    // [새로고침], [다시 시도]: 사용자 목록 키 전체(지금 보는 조건은 바로, 전에 본 조건은 다음에 열 때 다시)
    const refresh = () => void queryClient.invalidateQueries({ queryKey: userKeys.lists })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(다른 목록과 같음)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">사용자</h1>
                <Button onClick={() => openForm({ mode: 'create' })} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    사용자 추가
                </Button>
            </div>

            <div className="flex shrink-0 items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화를 누르면 아직 적용 전인 입력 글자와 300ms 타이머까지 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="사용자 검색"
                    placeholder="이름 또는 사번 검색"
                    maxLength={100}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                    className="flex-1"
                />
                <Select
                    label="권한"
                    icon={IconShield}
                    value={role}
                    options={USER_ROLE_OPTIONS}
                    onChange={(next) => list.setFilter('role', next)}
                    className="w-44"
                />
                <Select
                    label="소속"
                    icon={IconBuilding}
                    value={tenancyCode}
                    options={tenancyOptions}
                    onChange={(next) => list.setFilter('tenancyCode', next)}
                    className="w-52"
                />
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={status}
                    options={USER_STATUS_OPTIONS}
                    onChange={(next) => list.setFilter('status', next)}
                    className="w-40"
                />
                {/* 초기화: 검색, 필터만 지우고 정렬은 둠(목록 공통) */}
                <button
                    type="button"
                    onClick={() => list.resetFilters()}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            {/* 표 + 상세 패널(400px, IV-01과 같은 배치). 패널은 고른 사번이 있을 때만(처음엔 닫힘, 정할 것 A).
                목록이 0건이거나 실패여도 주소에 사번이 있으면 패널은 상세를 따로 불러 엶 */}
            <div className="flex min-h-0 flex-1 gap-4">
                <div className="flex min-w-0 flex-1 flex-col">
                    <DataTable
                        label="사용자 목록"
                        columns={makeColumns(tenancyName, menuItems)}
                        rowKey={(row) => row.employeeNumber}
                        data={users.data}
                        isError={users.isError}
                        onRefresh={refresh}
                        list={list}
                        countUnit="명"
                        noResultHint="검색어를 바꾸거나 권한, 소속, 상태 필터를 해제해 보세요."
                        onRowClick={select}
                        isRowSelected={(row) => row.employeeNumber === selected}
                    />
                </div>
                {/* key: 다른 사용자를 고르면 패널을 새로 만듦(이전 사용자의 내용이 잠깐 보이지 않게, IV-01과 같음) */}
                {selected && (
                    <UserDetailPanel
                        key={selected}
                        employeeNumber={selected}
                        onClose={() => setSelected(null)}
                        onAction={ask}
                        onEdit={(user) => openForm({ mode: 'edit', employeeNumber: user.employeeNumber })}
                    />
                )}
            </div>

            <UserActionDialogs action={action} onClose={() => setAction(null)} />
            {form && <UserFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
        </div>
    )
}

// 7열(사번, 이름, 소속, 권한, 상태, 가입일, ⋮). ⋮ 빼고 모두 정렬. 소속 열은 이름을 보여 주지만 정렬은 코드 기준(US-02, 서버가 소속 이름을
// 보관하지 않음). 이름 칸이 줄 고르기 버튼(화면 명세 '이름은 버튼으로 만들어 Tab, Enter로도 열림'). 너비는 소속만 비워 남은 폭을 갖게 함.
// 고정 열 합 568px: 상세 패널을 열면 1440폭에서 표가 704px라, 소속 칸에 가장 긴 지점 이름(서울 영등포지점, 약 102px)이 들어가게 줄임
function makeColumns(
    tenancyName: (code: string) => string,
    menuItems: (row: UserRow) => RowMenuItem[],
): readonly Column<UserRow, UserSortField>[] {
    return [
        { key: 'employeeNumber', header: '사번', sortField: 'employeeNumber', className: 'w-24', render: (row) => row.employeeNumber },
        { key: 'name', header: '이름', sortField: 'name', tone: 'strong', rowButton: true, className: 'w-24', render: (row) => row.name },
        { key: 'tenancy', header: '소속', sortField: 'tenancyCode', render: (row) => tenancyName(row.tenancyCode) },
        { key: 'role', header: '권한', sortField: 'role', className: 'w-28', render: (row) => ROLE_LABEL[row.role] },
        {
            key: 'status',
            header: '상태',
            sortField: 'status',
            className: 'w-28 pl-6',
            render: (row) => <StatusDot tone={USER_STATUS_VIEW[row.status].tone}>{USER_STATUS_VIEW[row.status].label}</StatusDot>,
        },
        { key: 'createdAt', header: '가입일', sortField: 'createdAt', className: 'w-24', render: (row) => row.createdAt },
        {
            key: 'menu',
            header: '',
            align: 'right',
            className: 'w-14',
            render: (row) => <RowMenu label={`${row.employeeNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}
