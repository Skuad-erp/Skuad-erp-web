// IM-01 부품 목록. 모든 역할이 보고 변경은 본사 역할만. 상세 화면이 없어 줄을 눌러도 열리는 것이 없음
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconCategory, IconCircleCheck, IconPlus } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import {
    ApiError,
    itemKeys,
    useItemCategories,
    useItemCount,
    useItems,
    useSetItemActive,
    type ItemRow,
    type ItemSortField,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ, formatNumber, useLastPageFallback, useListParams, type Role } from '@/shared/lib'
import {
    Button,
    ConfirmModal,
    DataTable,
    KpiTile,
    ResetButton,
    SearchInput,
    Select,
    StatusDot,
    TextAction,
    UnitChip,
    useToast,
    type Column,
    type SelectOption,
} from '@/shared/ui'
import { ITEM_LIST, ITEM_STATUS_OPTIONS, itemStatusOf, statusFilterOf } from '../model/itemList'
import { ItemFormModal, type ItemFormTarget } from './ItemFormModal'

// 활성 변경 결과를 모를 때. 바꿀 값을 보내는 요청이라 다시 보내도 같아서 잠금 없이 안내만
const UNKNOWN_OUTCOME = '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.'

export function ItemsPage() {
    const role = useAuthStore((s) => s.user?.role)
    // 등록, 수정, 활성 변경은 본사 세 역할. 지점은 조회만
    const canManage = role !== undefined && (HQ as readonly Role[]).includes(role)
    const list = useListParams(ITEM_LIST)
    const { keyword, status } = list.params
    const statusFilter = statusFilterOf(status)
    const queryClient = useQueryClient()
    const showToast = useToast()

    // 주소의 분류가 후보에 없으면 조건에서 뺌(칸은 '전체'인데 목록만 걸러지지 않게)
    // 후보를 받기 전이나 실패면 주소 값 그대로 보내고 임시 후보로 보임
    const categories = useItemCategories()
    const urlCategory = list.params.category
    const categoryOptions: readonly SelectOption[] = categories.data
        ? categories.data.map((name) => ({ value: name, label: name }))
        : urlCategory
          ? [{ value: urlCategory, label: urlCategory }]
          : []
    const category = categories.data && urlCategory && !categories.data.includes(urlCategory) ? undefined : urlCategory

    const items = useItems({ ...list.params, category, status: statusFilter })
    useLastPageFallback(list, items)

    // 숫자 상자는 검색, 필터와 상관없는 전체 기준. 누르면 다른 조건을 지우고 그 상태만(숫자와 목록 건수가 맞게)
    const activeCount = useItemCount('ACTIVE')
    const inactiveCount = useItemCount('INACTIVE')
    const isOnly = (tileStatus: 'INACTIVE' | undefined) => !keyword && !category && status === tileStatus
    const toggleInactive = () => (isOnly('INACTIVE') ? list.resetFilters() : list.resetFilters({ filters: { status: 'INACTIVE' } }))

    // 추가, 수정 모달: 열 때마다 key를 바꿔 새로 만들고, 닫아도 남겨 둠(커서가 연 버튼으로 돌아가게)
    const [form, setForm] = useState<{ key: number; open: boolean; target: ItemFormTarget } | null>(null)
    const openForm = (target: ItemFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 비활성은 확인 모달을 거치고 재활성은 바로 보냄. 처리 중 표시가 섞이지 않게 요청을 둘로 나눔
    const deactivate = useSetItemActive()
    const reactivate = useSetItemActive()
    const [deactivating, setDeactivating] = useState<ItemRow | null>(null)
    const changeActive = (request: typeof deactivate, row: ItemRow, active: boolean, done?: () => void) => {
        // 그사이 로그인 사용자가 바뀌었으면 결과를 버림. 목록 재조회는 훅이 함
        const session = sessionGeneration()
        void request.mutateAsync({ sku: row.sku, active }).then(
            (result) => {
                if (sessionGeneration() !== session) return
                done?.()
                // 보낸 값이 아니라 응답의 active로
                showToast({ message: `${row.sku} 부품을 ${result.active ? '활성' : '비활성'}으로 바꿨습니다.` })
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                done?.() // 확인 모달은 닫고 알림(열린 동안은 토스트가 dim 아래에 가려짐)
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME })
                // 404, 409 모두 서버 문구. 다시 받기는 훅이 함
                if (failure === 'refused') showToast({ message: (error as ApiError).message })
            },
        )
    }

    // 줄 끝 글자 버튼(행 메뉴 대신, 12/20). 비활성 부품은 재활성만(수정은 재활성한 뒤에).
    // [비활성]과 [재활성]을 같은 자리에 둬서 바뀌어도 버튼이 새로 만들어지지 않음(키보드 커서가 남음)
    const rowActions = (row: ItemRow): ReactNode => (
        <>
            {row.active && (
                <TextAction label={`${row.sku} 수정`} onClick={() => openForm({ mode: 'edit', sku: row.sku })}>
                    수정
                </TextAction>
            )}
            {row.active ? (
                <TextAction label={`${row.sku} 비활성`} tone="danger" onClick={() => setDeactivating(row)}>
                    비활성
                </TextAction>
            ) : (
                <TextAction label={`${row.sku} 재활성`} onClick={() => changeActive(reactivate, row, true)}>
                    재활성
                </TextAction>
            )}
        </>
    )

    // [새로고침], [다시 시도]: 목록과 숫자 상자(둘 다 목록 키), 분류 후보를 함께
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: itemKeys.lists })
        void queryClient.invalidateQueries({ queryKey: itemKeys.categories })
    }
    const goCreate = () => openForm({ mode: 'create' })

    // 필터 줄 [초기화]와 표 안 [필터 초기화]가 같이 씀. 상태는 기본(활성)이 아니라 전체로
    const clearFilters = () => list.resetFilters({ filters: { status: 'ALL' } })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">부품</h1>
                {canManage && (
                    <Button onClick={goCreate} className="ml-auto gap-1.5">
                        <IconPlus size={16} aria-hidden />
                        부품 추가
                    </Button>
                )}
            </div>

            {/* 1개 이상이면 숫자를 상태 점과 같은 색으로(활성 초록, 비활성 회색). 기본 상태 필터가 활성인 것이 보이게 */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile
                    label="활성 부품"
                    value={activeCount.data}
                    valueTone={activeCount.data ? 'success' : undefined}
                    isError={activeCount.isError}
                    onRetry={refresh}
                    onClick={() => list.resetFilters()}
                    selected={isOnly(undefined)}
                />
                <KpiTile
                    label="비활성 부품"
                    value={inactiveCount.data}
                    valueTone={inactiveCount.data ? 'muted' : undefined}
                    isError={inactiveCount.isError}
                    onRetry={refresh}
                    onClick={toggleInactive}
                    selected={isOnly('INACTIVE')}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화하면 적용 전 입력 글자와 300ms 타이머까지 비움. 서버 최대 100자 */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 · SKU 검색"
                    maxLength={100}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                />
                <Select
                    label="분류"
                    icon={IconCategory}
                    value={category}
                    options={categoryOptions}
                    onChange={(next) => list.setFilter('category', next)}
                    className="w-44"
                />
                {/* 기본이 활성이라 '전체'는 ALL로, 활성은 주소에서 뺌 */}
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={statusFilter === 'ALL' ? undefined : statusFilter}
                    options={ITEM_STATUS_OPTIONS}
                    onChange={(next) => list.setFilter('status', next === undefined ? 'ALL' : next === 'INACTIVE' ? 'INACTIVE' : undefined)}
                    className="w-40"
                />
                <ResetButton onClick={clearFilters} />
            </div>

            <DataTable
                label="부품 목록"
                columns={makeColumns(canManage ? rowActions : null)}
                rowKey={(row) => row.sku}
                data={items.data}
                isError={items.isError}
                onRefresh={refresh}
                list={list}
                onResetFilters={clearFilters}
                emptyAction={
                    canManage && (
                        <Button onClick={goCreate} className="w-35">
                            부품 추가
                        </Button>
                    )
                }
            />

            {form && <ItemFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
            {/* 되돌릴 수 있는 동작이라 빨강이 아닌 주 버튼. 재고가 남아도 바꿀 수 있어 불가 안내는 없음 */}
            <ConfirmModal
                open={deactivating !== null}
                title="부품 비활성"
                target={deactivating ? `${deactivating.sku} ${deactivating.name}` : ''}
                result="비활성으로 바꾸면 신규 발주, 조정에서 제외됩니다."
                confirmLabel="비활성"
                pending={deactivate.isPending}
                onConfirm={() => deactivating && changeActive(deactivate, deactivating, false, () => setDeactivating(null))}
                onClose={() => setDeactivating(null)}
            />
        </div>
    )
}

// 서버 일시(서울)에서 날짜만. 시간대는 바꾸지 않음
const dateOf = (value: string) => value.slice(0, 10)

// 단가는 서버 정렬 값에 없어 정렬 안 됨. 변경 권한이 없으면 글자 버튼 열이 없음
// 너비는 부품명만 비워 남은 폭을 갖게 함
function makeColumns(rowActions: ((row: ItemRow) => ReactNode) | null): readonly Column<ItemRow, ItemSortField>[] {
    const columns: Column<ItemRow, ItemSortField>[] = [
        { key: 'sku', header: 'SKU', sortField: 'sku', tone: 'muted', width: 168, render: (row) => row.sku },
        {
            key: 'name',
            header: '부품명',
            sortField: 'name',
            tone: 'strong',
            // 넘치면 말줄임, 마우스를 올리면 전체
            render: (row) => (
                <span className="block truncate" title={row.name}>
                    {row.name}
                </span>
            ),
        },
        { key: 'category', header: '분류', sortField: 'category', width: 112, render: (row) => row.category },
        { key: 'unit', header: '단위', sortField: 'unit', width: 80, render: (row) => <UnitChip unit={row.unit} /> },
        { key: 'unitPrice', header: '단가 (원)', width: 112, render: (row) => formatNumber(row.unitPrice) },
        {
            key: 'defaultSafetyStock',
            header: '기본 안전재고',
            sortField: 'defaultSafetyStock',
            width: 128,
            render: (row) => formatNumber(row.defaultSafetyStock),
        },
        {
            key: 'status',
            header: '상태',
            sortField: 'active',
            width: 104,
            render: (row) => {
                const status = itemStatusOf(row.active)
                return <StatusDot tone={status.tone}>{status.label}</StatusDot>
            },
        },
        { key: 'createdAt', header: '등록일', sortField: 'createdAt', width: 104, render: (row) => dateOf(row.createdAt) },
        { key: 'updatedAt', header: '수정일', sortField: 'updatedAt', width: 104, render: (row) => dateOf(row.updatedAt) },
    ]
    if (rowActions)
        columns.push({
            key: 'actions',
            header: '',
            align: 'right',
            width: 104,
            render: (row) => <span className="inline-flex gap-3">{rowActions(row)}</span>,
        })
    return columns
}
