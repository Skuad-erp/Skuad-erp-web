// WH-01 창고(본사 세 역할, 변경은 ADMIN과 HQ_MANAGER). 설계 docs/designs/wh-warehouses.md 2장.
// 공급사 목록(PO-04)과 같은 틀(목록 + 폼 모달 + 행 메뉴 활성 변경)에 숫자 상자, 검색, 유형과 상태 필터, 정렬을 더함.
// 상세 화면이 없는 목록이라 줄을 눌러도 열리는 것이 없고 행 메뉴 첫 항목이 '수정'(공통 규칙 ⑦). 추가, 수정은 WarehouseFormModal
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck, IconPlus, IconRestore } from '@tabler/icons-react'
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
    RowMenu,
    SearchInput,
    Select,
    StatusDot,
    useToast,
    type Column,
    type RowMenuItem,
} from '@/shared/ui'
import { WAREHOUSE_TYPE_LABEL } from '../model/warehouseForm'
import { WAREHOUSE_LIST, WAREHOUSE_STATUS_OPTIONS, WAREHOUSE_TYPE_OPTIONS, statusFilterOf, warehouseStatusOf } from '../model/warehouseList'
import { WarehouseFormModal, type WarehouseFormTarget } from './WarehouseFormModal'

// 활성 변경의 결과를 모를 때(응답 없음, 503). 바꿀 값을 보내는 요청이라 다시 보내도 결과가 같아 결과 확인 잠금(CM-08) 없이 안내만(공급사와 같음)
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

    // 숫자 상자(화면 명세 WH-01): 검색, 필터와 상관없는 전체 기준. 본사, 지점은 활성 기준, 비활성은 유형 전체
    const hqCount = useWarehouseCount({ type: 'HQ', status: 'ACTIVE' })
    const branchCount = useWarehouseCount({ type: 'BRANCH', status: 'ACTIVE' })
    const inactiveCount = useWarehouseCount({ status: 'INACTIVE' })
    // 누르면 '그 조건만'으로(검색어가 남으면 숫자와 목록 건수가 달라져서, SO 목록 숫자 상자와 같은 방식). 이미 그 조건이면 풂
    const isOnly = (tile: { type?: 'HQ' | 'BRANCH'; status?: 'INACTIVE' }) => !keyword && type === tile.type && status === tile.status
    const toggleTile = (tile: { type?: 'HQ' | 'BRANCH'; status?: 'INACTIVE' }) =>
        isOnly(tile) ? list.resetFilters() : list.resetFilters({ filters: tile })

    // 추가, 수정 모달: 열 때마다 key를 바꿔 새로 만들고(입력 버림), 닫아도 남겨 둠(닫힐 때 커서가 연 버튼으로 돌아가게, 공급사와 같음)
    const [form, setForm] = useState<{ key: number; open: boolean; target: WarehouseFormTarget } | null>(null)
    const openForm = (target: WarehouseFormTarget) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, open: true, target }))
    const closeForm = () => setForm((prev) => prev && { ...prev, open: false })

    // 활성 변경(WH-API-05). 비활성은 확인 모달을 거치고(화면 명세) 재활성은 바로 보냄. 처리 중 표시가 섞이지 않게 요청을 둘로 나눔
    const deactivate = useSetWarehouseActive()
    const reactivate = useSetWarehouseActive()
    const [deactivating, setDeactivating] = useState<WarehouseRow | null>(null)
    const changeActive = (request: typeof deactivate, row: WarehouseRow, active: boolean, done?: () => void) => {
        // 결과는 mutateAsync의 약속으로 받음(그사이 사용자가 바뀌었으면 버림, 공급사와 같음). 목록 재조회는 훅이 함
        const session = sessionGeneration()
        void request.mutateAsync({ code: row.code, active }).then(
            (result) => {
                if (sessionGeneration() !== session) return
                done?.()
                // 상태는 보낸 값이 아니라 응답(창고 상세)의 active로(서버가 저장한 값). 코드는 요청에 쓴 행의 코드(응답 code와 같음)
                showToast({ message: `${row.code} 창고를 ${result.active ? '활성' : '비활성'}으로 바꿨습니다.` })
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                done?.() // 확인 모달은 닫고 알림(열린 동안은 토스트가 dim 아래에 가려짐)
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME })
                // 재고 남음, 담당 창고, 마지막 본사 창고, 도착 대기, 보류(409) 모두 오류 코드와 상관없이 서버 문구(12/2).
                // 지점 재활성 거절만 400 VALIDATION_ERROR라 맨 위 문구가 늘 '요청 값이 올바르지 않습니다.'이고 이유(담당 본사 창고가
                // 비활성)는 details.supplyWarehouseCode에만 있음(12/16 Inventory 코드 확인) → details의 첫 서버 문구(PO 확정 거절과 같은 함수)
                if (failure === 'refused') showToast({ message: refusalMessage(error as ApiError) })
            },
        )
    }

    const menuItems = (row: WarehouseRow): RowMenuItem[] => [
        { label: '수정', onSelect: () => openForm({ mode: 'edit', code: row.code }) },
        row.active
            ? { label: '비활성', danger: true, dividerBefore: true, onSelect: () => setDeactivating(row) }
            : { label: '재활성', dividerBefore: true, onSelect: () => changeActive(reactivate, row, true) },
    ]

    // [새로고침], [다시 시도]: 목록과 숫자 상자(둘 다 목록 키)를 함께
    const refresh = () => void queryClient.invalidateQueries({ queryKey: warehouseKeys.lists })
    const goCreate = () => openForm({ mode: 'create' })

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(다른 목록과 같음)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">창고</h1>
                {canManage && (
                    <Button onClick={goCreate} className="ml-auto gap-1.5">
                        <IconPlus size={16} aria-hidden />
                        창고 추가
                    </Button>
                )}
            </div>

            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile
                    label="본사 창고"
                    value={hqCount.data}
                    isError={hqCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ type: 'HQ' })}
                    selected={isOnly({ type: 'HQ' })}
                />
                <KpiTile
                    label="지점 창고"
                    value={branchCount.data}
                    isError={branchCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ type: 'BRANCH' })}
                    selected={isOnly({ type: 'BRANCH' })}
                />
                <KpiTile
                    label="비활성"
                    value={inactiveCount.data}
                    isError={inactiveCount.isError}
                    onRetry={refresh}
                    onClick={() => toggleTile({ status: 'INACTIVE' })}
                    selected={isOnly({ status: 'INACTIVE' })}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화를 누르면 아직 적용 전인 입력 글자와 300ms 타이머까지 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="창고 검색"
                    placeholder="창고명 또는 코드 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(next, options) => list.setFilter('keyword', next, options)}
                    className="min-w-50 flex-1"
                />
                <Select
                    label="유형"
                    icon={IconBuildingWarehouse}
                    value={type}
                    options={WAREHOUSE_TYPE_OPTIONS}
                    onChange={(next) => list.setFilter('type', next)}
                    className="w-40"
                />
                {/* 기본이 활성이라 Select의 '전체'(값 없음)는 ALL로, 활성은 주소에서 뺌(warehouseList.ts) */}
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={statusFilter === 'ALL' ? undefined : statusFilter}
                    options={WAREHOUSE_STATUS_OPTIONS}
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
                label="창고 목록"
                columns={makeColumns(canManage ? menuItems : null)}
                rowKey={(row) => row.code}
                data={warehouses.data}
                isError={warehouses.isError}
                onRefresh={refresh}
                list={list}
                emptyAction={
                    canManage && (
                        <Button onClick={goCreate} className="w-35">
                            창고 추가
                        </Button>
                    )
                }
            />

            {form && <WarehouseFormModal key={form.key} open={form.open} target={form.target} onClose={closeForm} />}
            {/* 되돌릴 수 있는 동작이라 빨강 채움이 아닌 주 버튼(ConfirmModal 규칙, 공급사와 같음). 대상 줄은 조사 없이 코드와 이름.
                결과 줄은 화면 명세 WH-01(새 입고, 출고, 조정에서 빠짐, 기존 재고와 이력은 조회 가능, 재고 남음, 출고 중, 도착 대기면 불가) */}
            <ConfirmModal
                open={deactivating !== null}
                title="창고 비활성"
                target={deactivating ? `${deactivating.code} ${deactivating.name}` : ''}
                result="비활성으로 바꾸면 새 입고, 출고, 재고 조정에서 빠지고 지금까지의 재고와 이력은 계속 볼 수 있습니다. 재고가 남아 있거나 출고 중, 도착 대기인 발주가 있으면 바꿀 수 없습니다."
                confirmLabel="비활성"
                pending={deactivate.isPending}
                onConfirm={() => deactivating && changeActive(deactivate, deactivating, false, () => setDeactivating(null))}
                onClose={() => setDeactivating(null)}
            />
        </div>
    )
}

// 7열(코드, 창고명, 유형, 담당 창고, 주소, 상태, ⋮). 변경 권한이 없으면 ⋮ 열이 없음(화면 명세 '수정 권한이 없으면 ⋮ 없음').
// 너비는 주소만 비워 남은 폭을 갖게 함(DataTable table-fixed). 긴 주소는 말줄임, 마우스를 올리면 전체(화면 명세)
function makeColumns(menuItems: ((row: WarehouseRow) => RowMenuItem[]) | null): readonly Column<WarehouseRow, WarehouseSortField>[] {
    const columns: Column<WarehouseRow, WarehouseSortField>[] = [
        { key: 'code', header: '창고 코드', sortField: 'code', tone: 'strong', width: 144, render: (row) => row.code },
        { key: 'name', header: '창고명', sortField: 'name', width: 192, render: (row) => row.name },
        { key: 'type', header: '유형', sortField: 'type', width: 96, render: (row) => WAREHOUSE_TYPE_LABEL[row.type] },
        {
            key: 'supply',
            header: '담당 창고',
            width: 144,
            // 지점만 담당 본사 창고가 있음(FR-WH-02, 본사는 null)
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
            className: 'pl-6',
            render: (row) => {
                const status = warehouseStatusOf(row.active)
                return <StatusDot tone={status.tone}>{status.label}</StatusDot>
            },
        },
    ]
    if (menuItems)
        columns.push({
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.code} 메뉴`} items={menuItems(row)} />,
        })
    return columns
}
