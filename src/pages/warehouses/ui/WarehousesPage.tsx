// WH-01 창고 목록(변경은 ADMIN과 HQ_MANAGER). 상세 화면이 없고 줄 끝 [수정], [비활성]으로 바로 엶
import { useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck, IconPlus } from '@tabler/icons-react'
import { failureOf, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import {
    ApiError,
    useSetWarehouseActive,
    useWarehouseCount,
    useWarehouses,
    warehouseKeys,
    type WarehouseRow,
    type WarehouseSortField,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ_MANAGERS, useLastPageFallback, useListParams, type Role } from '@/shared/lib'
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
    useToast,
    type Column,
} from '@/shared/ui'
import { WAREHOUSE_TYPE_LABEL } from '../model/warehouseForm'
import { WAREHOUSE_LIST, WAREHOUSE_STATUS_OPTIONS, WAREHOUSE_TYPE_OPTIONS, statusFilterOf, warehouseStatusOf } from '../model/warehouseList'
import { WarehouseFormModal, type WarehouseFormTarget } from './WarehouseFormModal'

// 활성 변경 결과를 모를 때. 바꿀 값을 보내는 요청이라 다시 보내도 같아서 CM-08 잠금 없이 안내만
const UNKNOWN_OUTCOME = '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.'

export function WarehousesPage() {
    const role = useAuthStore((s) => s.user?.role)
    const canManage = role !== undefined && (HQ_MANAGERS as readonly Role[]).includes(role)
    const list = useListParams(WAREHOUSE_LIST)
    const { keyword, type, status } = list.params
    const statusFilter = statusFilterOf(status)
    const warehouses = useWarehouses({ ...list.params, status: statusFilter })
    useLastPageFallback(list, warehouses)
    const queryClient = useQueryClient()
    const showToast = useToast()

    // 숫자 상자는 검색, 필터와 상관없는 전체 기준. 본사, 지점은 활성만, 비활성은 유형 전체
    const hqCount = useWarehouseCount({ type: 'HQ', status: 'ACTIVE' })
    const branchCount = useWarehouseCount({ type: 'BRANCH', status: 'ACTIVE' })
    const inactiveCount = useWarehouseCount({ status: 'INACTIVE' })
    // 누르면 그 조건만 남김(검색어가 남으면 숫자와 목록 건수가 달라져서). 이미 그 조건이면 풂
    const isOnly = (tile: { type?: 'HQ' | 'BRANCH'; status?: 'INACTIVE' }) => !keyword && type === tile.type && status === tile.status
    const toggleTile = (tile: { type?: 'HQ' | 'BRANCH'; status?: 'INACTIVE' }) =>
        isOnly(tile) ? list.resetFilters() : list.resetFilters({ filters: tile })

    // 모달은 열 때마다 key를 바꿔 새로 만들고, 닫아도 남겨 둠(닫힐 때 커서가 연 버튼으로 돌아가게)
    const [form, setForm] = useState<{ key: number; open: boolean; target: WarehouseFormTarget } | null>(null)
    const openForm = (target: WarehouseFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 비활성은 확인 모달을 거치고 재활성은 바로 보냄. 처리 중 표시가 섞이지 않게 요청을 둘로 나눔
    const deactivate = useSetWarehouseActive()
    const reactivate = useSetWarehouseActive()
    const [deactivating, setDeactivating] = useState<WarehouseRow | null>(null)
    const changeActive = (request: typeof deactivate, row: WarehouseRow, active: boolean, done?: () => void) => {
        // 그사이 사용자가 바뀌었으면 결과를 버림. 목록 재조회는 훅이 함
        const session = sessionGeneration()
        void request.mutateAsync({ code: row.code, active }).then(
            (result) => {
                if (sessionGeneration() !== session) return
                done?.()
                // 상태는 보낸 값이 아니라 응답의 active로
                showToast({ message: `${row.code} 창고를 ${result.active ? '활성' : '비활성'}으로 바꿨습니다.` })
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                done?.() // 확인 모달을 닫고 알림(열린 동안은 토스트가 가려짐)
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME })
                // 거절은 서버 문구로. 지점 재활성 거절(400)은 이유가 details에만 있어 refusalMessage가 details 문구를 꺼냄
                if (failure === 'refused') showToast({ message: refusalMessage(error as ApiError) })
            },
        )
    }

    // 줄 끝 글자 버튼(행 메뉴 대신, 12/20). 비활성 창고도 수정할 수 있음
    const rowActions = (row: WarehouseRow): ReactNode => (
        <>
            <TextAction label={`${row.code} 수정`} onClick={() => openForm({ mode: 'edit', code: row.code })}>
                수정
            </TextAction>
            {row.active ? (
                <TextAction label={`${row.code} 비활성`} tone="danger" onClick={() => setDeactivating(row)}>
                    비활성
                </TextAction>
            ) : (
                <TextAction label={`${row.code} 재활성`} onClick={() => changeActive(reactivate, row, true)}>
                    재활성
                </TextAction>
            )}
        </>
    )

    // 목록과 숫자 상자(둘 다 목록 키)를 함께 다시 받음
    const refresh = () => void queryClient.invalidateQueries({ queryKey: warehouseKeys.lists })
    const goCreate = () => openForm({ mode: 'create' })

    // 필터 줄 [초기화]와 표 안 [필터 초기화]가 같이 씀. 상태는 기본(활성)이 아니라 전체로
    const clearFilters = () => list.resetFilters({ filters: { status: 'ALL' } })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">창고</h1>
                {canManage && (
                    <Button onClick={goCreate} className="ml-auto gap-1.5">
                        <IconPlus size={16} aria-hidden />
                        창고 추가
                    </Button>
                )}
            </div>

            {/* 본사, 지점 창고는 활성 기준이라 1개 이상이면 활성 점과 같은 초록, 비활성은 회색 */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile
                    label="본사 창고"
                    value={hqCount.data}
                    valueTone={hqCount.data ? 'success' : undefined}
                    isError={hqCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ type: 'HQ' })}
                    selected={isOnly({ type: 'HQ' })}
                />
                <KpiTile
                    label="지점 창고"
                    value={branchCount.data}
                    valueTone={branchCount.data ? 'success' : undefined}
                    isError={branchCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ type: 'BRANCH' })}
                    selected={isOnly({ type: 'BRANCH' })}
                />
                <KpiTile
                    label="비활성"
                    value={inactiveCount.data}
                    valueTone={inactiveCount.data ? 'muted' : undefined}
                    isError={inactiveCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ status: 'INACTIVE' })}
                    selected={isOnly({ status: 'INACTIVE' })}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화 때 적용 전 입력 글자와 타이머까지 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="창고 검색"
                    placeholder="창고명 · 코드 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                />
                <Select
                    label="유형"
                    icon={IconBuildingWarehouse}
                    value={type}
                    options={WAREHOUSE_TYPE_OPTIONS}
                    onChange={(next) => list.setFilter('type', next)}
                    className="w-40"
                />
                {/* 기본이 활성이라 '전체'는 ALL로, 활성은 주소에서 뺌 */}
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={statusFilter === 'ALL' ? undefined : statusFilter}
                    options={WAREHOUSE_STATUS_OPTIONS}
                    onChange={(next) => list.setFilter('status', next === undefined ? 'ALL' : next === 'INACTIVE' ? 'INACTIVE' : undefined)}
                    className="w-40"
                />
                <ResetButton onClick={clearFilters} />
            </div>

            <DataTable
                label="창고 목록"
                columns={makeColumns(canManage ? rowActions : null)}
                rowKey={(row) => row.code}
                data={warehouses.data}
                isError={warehouses.isError}
                onRefresh={refresh}
                list={list}
                onResetFilters={clearFilters}
                emptyAction={
                    canManage && (
                        <Button onClick={goCreate} className="w-35">
                            창고 추가
                        </Button>
                    )
                }
            />

            {form && <WarehouseFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
            {/* 되돌릴 수 있는 동작이라 빨강 대신 주 버튼 */}
            <ConfirmModal
                open={deactivating !== null}
                title="창고 비활성"
                target={deactivating ? `${deactivating.code} ${deactivating.name}` : ''}
                result="비활성으로 바꾸면 새 입고, 출고, 재고 조정에서 빠집니다. 재고나 진행 중인 발주가 있으면 바꿀 수 없습니다."
                confirmLabel="비활성"
                pending={deactivate.isPending}
                onConfirm={() => deactivating && changeActive(deactivate, deactivating, false, () => setDeactivating(null))}
                onClose={() => setDeactivating(null)}
            />
        </div>
    )
}

// 변경 권한이 없으면 글자 버튼 열이 없음. 주소만 너비를 비워 남은 폭을 갖게 함
function makeColumns(rowActions: ((row: WarehouseRow) => ReactNode) | null): readonly Column<WarehouseRow, WarehouseSortField>[] {
    const columns: Column<WarehouseRow, WarehouseSortField>[] = [
        { key: 'code', header: '창고 코드', sortField: 'code', tone: 'strong', width: 144, render: (row) => row.code },
        { key: 'name', header: '창고명', sortField: 'name', width: 192, render: (row) => row.name },
        { key: 'type', header: '유형', sortField: 'type', width: 96, render: (row) => WAREHOUSE_TYPE_LABEL[row.type] },
        {
            key: 'supply',
            header: '담당 창고',
            width: 144,
            // 지점만 담당 본사 창고가 있음(본사는 null)
            render: (row) => row.supplyWarehouse?.name ?? '—',
        },
        {
            key: 'address',
            header: '주소',
            tone: 'muted',
            render: (row) =>
                row.address ? (
                    <span className="block truncate" title={row.address}>
                        {row.address}
                    </span>
                ) : (
                    '—'
                ),
        },
        {
            key: 'status',
            header: '상태',
            sortField: 'active',
            width: 112,
            render: (row) => {
                const status = warehouseStatusOf(row.active)
                return <StatusDot tone={status.tone}>{status.label}</StatusDot>
            },
        },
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
