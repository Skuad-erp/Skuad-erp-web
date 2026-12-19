// US-01 사용자 목록(ADMIN). 줄을 누르면 ?selected=사번으로 오른쪽 상세 패널(US-03)
// 행 메뉴에는 정보 수정이 없고 패널 아래에만 있음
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

    // 소속: 표는 비활성 지점까지 이름으로, 필터 후보는 본사와 활성 지점만
    // 칸마다 훅을 부를 수 없어 이름 바꾸기를 여기서 한 번
    const allTenancies = useTenancies({ includeInactive: true })
    const activeTenancies = useTenancies({ includeInactive: false })
    const tenancyName = (code: string) => allTenancies.data?.find((t) => t.code === code)?.name ?? (allTenancies.isPending ? '' : '—')
    // 주소의 소속 코드가 후보에 없으면 조건에서 뺌(칸은 '전체'인데 목록만 걸러지지 않게)
    // 후보를 받기 전이나 실패면 주소 값 그대로 보내고 임시 후보로 보임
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

    // 고른 사용자(처음엔 없음). replace로 바꿔 뒤로 가기에 고른 줄마다 쌓이지 않게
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

    // 확인 모달에 넘길 대상(행 메뉴는 목록 줄, 패널은 상세의 값)
    const [action, setAction] = useState<UserAction | null>(null)
    const ask = (kind: UserActionKind, user: { employeeNumber: string; name: string }) =>
        setAction({ kind, employeeNumber: user.employeeNumber, name: user.name })

    // 추가, 수정 모달: 열 때마다 key를 바꿔 새로 만들고, 닫아도 남겨 둠(커서가 연 버튼으로 돌아가게)
    const [form, setForm] = useState<{ key: number; open: boolean; target: UserFormTarget } | null>(null)
    const openForm = (target: UserFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 행 메뉴. 정지 계정은 정지 대신 정지 해제, ADMIN 줄(본인)은 상세만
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

    // [새로고침], [다시 시도]: 사용자 목록 키 전체
    const refresh = () => void queryClient.invalidateQueries({ queryKey: userKeys.lists })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">사용자</h1>
                <Button onClick={() => openForm({ mode: 'create' })} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    사용자 추가
                </Button>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화하면 적용 전 입력 글자와 300ms 타이머까지 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="사용자 검색"
                    placeholder="이름 · 사번 검색"
                    maxLength={100}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                    className="min-w-50 flex-1"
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
                {/* 초기화: 검색, 필터만 지우고 정렬은 둠 */}
                <button
                    type="button"
                    onClick={() => list.resetFilters()}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            {/* 패널은 주소에 사번이 있을 때만. 목록이 0건이거나 실패여도 상세를 따로 불러 엶 */}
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
                {/* key: 다른 사용자를 고르면 패널을 새로 만듦(이전 내용이 잠깐 보이지 않게) */}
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

// 소속 열은 이름을 보여 주지만 정렬은 코드 기준(서버가 소속 이름을 보관하지 않음)
// 이름 칸은 줄 고르기 버튼(Tab, Enter로도 열림). 너비는 소속만 비워 남은 폭을 갖게 함
function makeColumns(
    tenancyName: (code: string) => string,
    menuItems: (row: UserRow) => RowMenuItem[],
): readonly Column<UserRow, UserSortField>[] {
    return [
        { key: 'employeeNumber', header: '사번', sortField: 'employeeNumber', width: 96, render: (row) => row.employeeNumber },
        { key: 'name', header: '이름', sortField: 'name', tone: 'strong', rowButton: true, width: 96, render: (row) => row.name },
        { key: 'tenancy', header: '소속', sortField: 'tenancyCode', render: (row) => tenancyName(row.tenancyCode) },
        { key: 'role', header: '권한', sortField: 'role', width: 112, render: (row) => ROLE_LABEL[row.role] },
        {
            key: 'status',
            header: '상태',
            sortField: 'status',
            width: 112,
            className: 'pl-6',
            render: (row) => <StatusDot tone={USER_STATUS_VIEW[row.status].tone}>{USER_STATUS_VIEW[row.status].label}</StatusDot>,
        },
        {
            key: 'lastLoginAt',
            header: '마지막 로그인',
            sortField: 'lastLoginAt',
            width: 144,
            render: (row) => row.lastLoginAt ?? <span className="text-text-hint">—</span>,
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.employeeNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}
