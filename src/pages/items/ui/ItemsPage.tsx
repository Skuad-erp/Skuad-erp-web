// IM-01 부품(모든 역할이 보고, 변경은 ADMIN, HQ_MANAGER, HQ_STAFF). 설계 docs/designs/im-items.md 2장.
// 창고 목록(WH-01)과 같은 틀(숫자 상자 + 필터 줄 + 표 + 폼 모달 + 행 메뉴 활성 변경). 다른 점: ① 지점 사용자도 보고(⋮와 추가 버튼 없음)
// ② HQ_STAFF도 바꿈 ③ 분류 필터 후보를 분류 목록 API로 받음 ④ 비활성 부품의 행 메뉴는 재활성만(명세 '재활성 후 수정').
// 상세 화면이 없는 목록이라 줄을 눌러도 열리는 것이 없음(IM-03 없음, 공통 규칙 ⑦). 추가, 수정은 ItemFormModal
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconCategory, IconCircleCheck, IconPlus, IconRestore } from '@tabler/icons-react'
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
    RowMenu,
    SearchInput,
    Select,
    StatusDot,
    UnitChip,
    useToast,
    type Column,
    type RowMenuItem,
    type SelectOption,
} from '@/shared/ui'
import { ITEM_LIST, ITEM_STATUS_OPTIONS, itemStatusOf, statusFilterOf } from '../model/itemList'
import { ItemFormModal, type ItemFormTarget } from './ItemFormModal'

// 활성 변경의 결과를 모를 때(응답 없음, 503). 바꿀 값을 보내는 요청이라 다시 보내도 결과가 같아 결과 확인 잠금(CM-08) 없이 안내만(창고와 같음)
const UNKNOWN_OUTCOME = '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.'

export function ItemsPage() {
    const role = useAuthStore((s) => s.user?.role)
    // 등록, 수정, 활성 변경은 본사 세 역할(Item SecurityConfig). 지점은 조회만
    const canManage = role !== undefined && (HQ as readonly Role[]).includes(role)
    const list = useListParams(ITEM_LIST)
    const { keyword, status } = list.params
    const statusFilter = statusFilterOf(status)
    const queryClient = useQueryClient()
    const showToast = useToast()

    // 분류 필터 후보: 분류 목록(IT-API-06, 비활성 부품의 분류까지). 주소의 분류가 후보에 없으면(손으로 고침) 목록을 받은 뒤엔 조건에서 뺌:
    // 칸은 '전체'인데 목록만 걸러지지 않게. 받기 전이나 실패면 주소 값 그대로 보내고 그 값을 임시 후보로 보임(PO-01 공급사 필터와 같은 규칙)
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

    // 숫자 상자(화면 명세 IM-01): 검색, 필터와 상관없는 전체 기준. 누르면 '그 상태만'으로(검색어, 분류가 남으면 숫자와 목록 건수가
    // 달라져서, WH-01과 같음). 활성은 기본 조건이라 조건 없이 들어오면 활성 상자가 눌린 모양이고, 눌러도 초기화와 같음
    const activeCount = useItemCount('ACTIVE')
    const inactiveCount = useItemCount('INACTIVE')
    const isOnly = (tileStatus: 'INACTIVE' | undefined) => !keyword && !category && status === tileStatus
    const toggleInactive = () => (isOnly('INACTIVE') ? list.resetFilters() : list.resetFilters({ filters: { status: 'INACTIVE' } }))

    // 추가, 수정 모달: 열 때마다 key를 바꿔 새로 만들고(입력 버림), 닫아도 남겨 둠(닫힐 때 커서가 연 버튼으로 돌아가게, 창고와 같음)
    const [form, setForm] = useState<{ key: number; open: boolean; target: ItemFormTarget } | null>(null)
    const openForm = (target: ItemFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 활성 변경(IT-API-05). 비활성은 확인 모달을 거치고(화면 명세) 재활성은 바로 보냄. 처리 중 표시가 섞이지 않게 요청을 둘로 나눔
    const deactivate = useSetItemActive()
    const reactivate = useSetItemActive()
    const [deactivating, setDeactivating] = useState<ItemRow | null>(null)
    const changeActive = (request: typeof deactivate, row: ItemRow, active: boolean, done?: () => void) => {
        // 결과는 mutateAsync의 약속으로 받음(그사이 사용자가 바뀌었으면 버림, 창고와 같음). 목록 재조회는 훅이 함
        const session = sessionGeneration()
        void request.mutateAsync({ sku: row.sku, active }).then(
            (result) => {
                if (sessionGeneration() !== session) return
                done?.()
                // 상태는 보낸 값이 아니라 응답(부품 상세)의 active로(서버가 저장한 값)
                showToast({ message: `${row.sku} 부품을 ${result.active ? '활성' : '비활성'}으로 바꿨습니다.` })
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                done?.() // 확인 모달은 닫고 알림(열린 동안은 토스트가 dim 아래에 가려짐)
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME })
                // 없어진 부품(404), 동시에 다른 수정이 낀 409 모두 오류 코드와 상관없이 서버 문구(12/2). 다시 받기는 훅이 함
                if (failure === 'refused') showToast({ message: (error as ApiError).message })
            },
        )
    }

    // 활성: 수정 / 구분선 / 비활성(빨강). 비활성: 재활성만(명세 IM-01, FR-IT-05, 06. 수정은 재활성한 뒤에, WH-01과 다름)
    const menuItems = (row: ItemRow): RowMenuItem[] =>
        row.active
            ? [
                  { label: '수정', onSelect: () => openForm({ mode: 'edit', sku: row.sku }) },
                  { label: '비활성', danger: true, dividerBefore: true, onSelect: () => setDeactivating(row) },
              ]
            : [{ label: '재활성', onSelect: () => changeActive(reactivate, row, true) }]

    // [새로고침], [다시 시도]: 목록과 숫자 상자(둘 다 목록 키), 분류 후보를 함께
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: itemKeys.lists })
        void queryClient.invalidateQueries({ queryKey: itemKeys.categories })
    }
    const goCreate = () => openForm({ mode: 'create' })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(다른 목록과 같음)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">부품</h1>
                {canManage && (
                    <Button onClick={goCreate} className="ml-auto gap-1.5">
                        <IconPlus size={16} aria-hidden />
                        부품 추가
                    </Button>
                )}
            </div>

            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile
                    label="활성 부품"
                    value={activeCount.data}
                    isError={activeCount.isError}
                    onRetry={refresh}
                    onClick={() => list.resetFilters()}
                    selected={isOnly(undefined)}
                />
                <KpiTile
                    label="비활성 부품"
                    value={inactiveCount.data}
                    isError={inactiveCount.isError}
                    onRetry={refresh}
                    onClick={toggleInactive}
                    selected={isOnly('INACTIVE')}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화를 누르면 아직 적용 전인 입력 글자와 300ms 타이머까지 비움(useListParams resetVersion). 서버 최대 100자 */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 또는 SKU 검색"
                    maxLength={100}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                    className="min-w-50 flex-1"
                />
                <Select
                    label="분류"
                    icon={IconCategory}
                    value={category}
                    options={categoryOptions}
                    onChange={(next) => list.setFilter('category', next)}
                    className="w-44"
                />
                {/* 기본이 활성이라 Select의 '전체'(값 없음)는 ALL로, 활성은 주소에서 뺌(itemList.ts) */}
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={statusFilter === 'ALL' ? undefined : statusFilter}
                    options={ITEM_STATUS_OPTIONS}
                    onChange={(next) => list.setFilter('status', next === undefined ? 'ALL' : next === 'INACTIVE' ? 'INACTIVE' : undefined)}
                    className="w-40"
                />
                {/* 초기화 — 검색, 필터만 지우고 정렬은 둠(목록 공통). 상태는 기본(활성)으로 */}
                <button
                    type="button"
                    onClick={() => list.resetFilters()}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            <DataTable
                label="부품 목록"
                columns={makeColumns(canManage ? menuItems : null)}
                rowKey={(row) => row.sku}
                data={items.data}
                isError={items.isError}
                onRefresh={refresh}
                list={list}
                emptyAction={
                    canManage && (
                        <Button onClick={goCreate} className="w-35">
                            부품 추가
                        </Button>
                    )
                }
            />

            {form && <ItemFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
            {/* 되돌릴 수 있는 동작이라 빨강 채움이 아닌 주 버튼(ConfirmModal 규칙, 창고와 같음). 대상 줄은 조사 없이 SKU와 부품명.
                결과 줄은 화면 명세 IM-01 '신규 발주, 조정에서 제외됩니다'. 재고가 남아도 바꿀 수 있어(D-08) 불가 안내는 없음 */}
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

// 서버 일시('2026-12-17T09:30:00+09:00', 서울)에서 날짜만(설계 2장 'yyyy-MM-dd'). 시간대는 바꾸지 않음(formatDateTime과 같은 규칙)
const dateOf = (value: string) => value.slice(0, 10)

// 10열(SKU, 부품명, 분류, 단위, 단가, 기본 안전재고, 상태, 등록일, 수정일, ⋮). 단가 말고 모두 정렬(서버 정렬 값에 단가 없음).
// 변경 권한이 없으면 ⋮ 열이 없음(명세 '지점 사용자는 ⋮ 없음'). 너비는 부품명만 비워 남은 폭을 갖게 함(DataTable table-fixed).
// 1440 화면에서 ⋮까지 있어도 가장 긴 시드 SKU 'GEAR-OIL-75W90-1L'과 부품명 '스태빌라이저 링크 (전륜)'이 잘리지 않는 폭
function makeColumns(menuItems: ((row: ItemRow) => RowMenuItem[]) | null): readonly Column<ItemRow, ItemSortField>[] {
    const columns: Column<ItemRow, ItemSortField>[] = [
        { key: 'sku', header: 'SKU', sortField: 'sku', tone: 'muted', width: 168, render: (row) => row.sku },
        {
            key: 'name',
            header: '부품명',
            sortField: 'name',
            tone: 'strong',
            // 넘치면 말줄임, 마우스를 올리면 전체(설계 2장)
            render: (row) => (
                <span className="block truncate" title={row.name}>
                    {row.name}
                </span>
            ),
        },
        { key: 'category', header: '분류', sortField: 'category', width: 112, render: (row) => row.category },
        { key: 'unit', header: '단위', sortField: 'unit', width: 80, render: (row) => <UnitChip unit={row.unit} /> },
        { key: 'unitPrice', header: '단가 (원)', align: 'right', width: 112, render: (row) => formatNumber(row.unitPrice) },
        {
            key: 'defaultSafetyStock',
            header: '기본 안전재고',
            sortField: 'defaultSafetyStock',
            align: 'right',
            width: 128,
            render: (row) => formatNumber(row.defaultSafetyStock),
        },
        {
            key: 'status',
            header: '상태',
            sortField: 'active',
            width: 104,
            className: 'pl-6',
            render: (row) => {
                const status = itemStatusOf(row.active)
                return <StatusDot tone={status.tone}>{status.label}</StatusDot>
            },
        },
        { key: 'createdAt', header: '등록일', sortField: 'createdAt', width: 104, render: (row) => dateOf(row.createdAt) },
        { key: 'updatedAt', header: '수정일', sortField: 'updatedAt', width: 104, render: (row) => dateOf(row.updatedAt) },
    ]
    if (menuItems)
        columns.push({
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.sku} 메뉴`} items={menuItems(row)} />,
        })
    return columns
}
