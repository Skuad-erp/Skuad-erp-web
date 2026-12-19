// IV-01 재고 조회: 숫자 상자, 필터 줄, 재고 표, 오른쪽 상세 패널(?selected=&selectedWarehouse=). 재고 조정 모달(IV-02)도 여기서 엶
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck, IconRestore, IconSortAscending } from '@tabler/icons-react'
import { stockKeys, useStockItemDetail, useStockSummary, useStocks, useWarehouseOptions, type StockRow, type StockSortField } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ_MANAGERS, formatMonthDayTime, formatNumber, useLastPageFallback, useListParams, type Role } from '@/shared/lib'
import { DataTable, KpiTile, MultiSelect, SearchInput, Select, StatusDot, type Column } from '@/shared/ui'
import type { AdjustItem, AdjustOutcome, AdjustOutcomes } from '../model/stockAdjust'
import { STOCK_LIST, STOCK_STATUS_LABEL, STOCK_STATUS_OPTIONS, STOCK_STATUS_TONE } from '../model/stockList'
import { InventoryDetailPanel } from './InventoryDetailPanel'
import { StockAdjustModal } from './StockAdjustModal'

export function InventoryPage() {
    const user = useAuthStore((s) => s.user)
    const isBranch = user?.tenancyType === 'BRANCH'
    const list = useListParams(STOCK_LIST)
    // 지점은 서버가 자기 지점으로 거름 → 창고 조건을 보내지 않음(주소에 다른 창고가 있어도 404가 나지 않게)
    const stocks = useStocks({ ...list.params, warehouseCodes: isBranch ? undefined : list.params.warehouseCodes })
    const summary = useStockSummary()
    const warehouses = useWarehouseOptions()
    useLastPageFallback(list, stocks)

    // 패널 부품: 주소의 SKU가 지금 페이지에 있으면 그것, 없으면 첫 줄. 렌더 중에 정하고 주소는 고치지 않음
    // (effect로 맞추면 조건을 바꿀 때마다 주소가 한 번 더 바뀜)
    const [searchParams, setSearchParams] = useSearchParams()
    const rows = stocks.data?.items ?? []
    const requested = searchParams.get('selected')
    const selectedSku = rows.some((r) => r.sku === requested) ? (requested ?? undefined) : rows[0]?.sku
    // 고른 줄(창고 + 부품): 주소의 창고 줄이 있으면 그것, 없으면 그 부품의 첫 줄(창고 없는 주소, 필터로 빠진 창고)
    const requestedWarehouse = searchParams.get('selectedWarehouse')
    const selectedRow =
        rows.find((r) => r.sku === selectedSku && r.warehouseCode === requestedWarehouse) ?? rows.find((r) => r.sku === selectedSku)
    const detail = useStockItemDetail(selectedSku)
    // 줄을 누르면 replace로 바꿈(뒤로 가기에 고른 줄마다 쌓이지 않게)
    const select = (row: StockRow) =>
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev)
                next.set('selected', row.sku)
                next.set('selectedWarehouse', row.warehouseCode)
                return next
            },
            { replace: true },
        )

    // [새로고침], [다시 시도]: 재고 키 전체를 무효화(새로고침한 목록 옆에 다른 시점의 수량이 섞여 보이지 않게)
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: stockKeys.all })

    // 숫자 상자를 누르면 상태 필터를 그 값으로, 이미 걸려 있으면 풂
    const toggleStatus = (status: 'SHORTAGE' | 'OUT') => list.setFilter('status', list.params.status === status ? undefined : status)
    const kpi = summary.data

    // 재고 조정은 ADMIN, HQ_MANAGER만. 열 때마다 key를 올려 새로 만들고, 닫아도 남겨 둠(커서가 연 버튼으로 돌아가게)
    const canAdjust = user !== null && (HQ_MANAGERS as readonly Role[]).includes(user.role)
    const [adjusting, setAdjusting] = useState<{ open: boolean; key: number; item: AdjustItem | null; warehouseCode: string | null }>({
        open: false,
        key: 0,
        item: null,
        warehouseCode: null,
    })
    // 닫힌 뒤 커서가 body에 떨어지면 제목으로. 조정으로 그 부품이 목록에서 빠지면 연 버튼이 없어져서
    // (Modal의 effect가 먼저 돌아 여기서는 dialog가 이미 닫혀 있음)
    const headingRef = useRef<HTMLHeadingElement>(null)
    // 결과를 모르는 조정(재고별). 모달 안에 두면 다시 열 때 사라져 잠금이 풀려서 페이지가 가짐
    const [outcomes, setOutcomes] = useState<AdjustOutcomes>({})
    const changeOutcome = (key: string, outcome: AdjustOutcome | null) =>
        setOutcomes((prev) => {
            const next = { ...prev }
            if (outcome) next[key] = outcome
            else delete next[key]
            return next
        })
    useEffect(() => {
        if (!adjusting.open && adjusting.key > 0 && (document.activeElement === null || document.activeElement === document.body))
            headingRef.current?.focus()
    }, [adjusting.open, adjusting.key])
    const openAdjust = () => {
        // 고른 줄의 부품과 창고를 미리 채워 현재고가 바로 보이게. 활성 부품일 때만(상세에는 활성 여부가 없어 목록 줄에서 읽음)
        // 창고는 조정 선택지(활성만)에 있을 때만. 비활성 창고 줄이면 부품만 채움
        const row = selectedRow
        const item = detail.data && row?.itemActive ? { sku: detail.data.sku, name: detail.data.itemName, unit: detail.data.unit } : null
        const warehouseCode = item && row && warehouses.data?.some((w) => w.code === row.warehouseCode) ? row.warehouseCode : null
        setAdjusting((prev) => ({ open: true, key: prev.key + 1, item, warehouseCode }))
    }
    const byRatio = list.params.sort === 'safetyRatio'

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 ref={headingRef} tabIndex={-1} className="text-title text-text outline-none">
                    재고 조회
                </h1>
            </div>

            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="총 SKU" value={kpi?.totalSkuCount} isError={summary.isError} onRetry={refresh} />
                <KpiTile
                    label="안전재고 미만"
                    value={kpi?.shortageCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('SHORTAGE')}
                    selected={list.params.status === 'SHORTAGE'}
                    valueTone={kpi && kpi.shortageCount > 0 ? 'warning' : undefined}
                />
                <KpiTile
                    label="재고 없음"
                    value={kpi?.outOfStockCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('OUT')}
                    selected={list.params.status === 'OUT'}
                    valueTone={kpi && kpi.outOfStockCount > 0 ? 'danger' : undefined}
                />
                <KpiTile label="최근 7일 조정" value={kpi?.recentAdjustmentCount} isError={summary.isError} onRetry={refresh} />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화하면 적용 전 입력 글자와 300ms 타이머까지 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 또는 SKU 검색"
                    maxLength={50}
                    value={list.params.keyword ?? ''}
                    onSearch={(keyword, options) => list.setFilter('keyword', keyword, options)}
                    className="min-w-50 flex-1"
                />
                {/* 지점은 자기 지점 고정. 소속 코드가 곧 창고 코드라 선택 목록을 기다리지 않음 */}
                <MultiSelect
                    label="창고"
                    icon={IconBuildingWarehouse}
                    values={isBranch && user ? [user.tenancyCode] : (list.params.warehouseCodes ?? [])}
                    options={(warehouses.data ?? []).map((w) => ({ value: w.code, label: w.name }))}
                    onChange={(codes) => list.setFilter('warehouseCodes', codes)}
                    disabled={isBranch}
                    className="w-50"
                />
                <Select
                    label="상태"
                    icon={IconCircleCheck}
                    value={list.params.status}
                    options={STOCK_STATUS_OPTIONS}
                    onChange={(status) => list.setFilter('status', status)}
                    className="w-40"
                />
                {/* 안전재고 대비순: 열이 없는 서버 정렬이라 토글 버튼. 다른 정렬을 고르면 저절로 꺼짐 */}
                <button
                    type="button"
                    aria-pressed={byRatio}
                    onClick={() => list.setSort(byRatio ? null : { sort: 'safetyRatio', direction: 'asc' })}
                    className={`flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-body ${
                        byRatio ? 'border-primary bg-nav-selected text-primary' : 'border-border-input bg-white text-text'
                    }`}
                >
                    <IconSortAscending size={16} aria-hidden />
                    안전재고 대비순
                </button>
                {/* 초기화: 검색, 필터만 지우고 정렬은 둠. 안전재고 대비순은 같이 끔 */}
                <button
                    type="button"
                    onClick={() => list.resetFilters({ sort: byRatio })}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            {/* 목록이 0건이거나 실패면 패널 없이 표가 폭 전체 */}
            <div className="flex min-h-0 flex-1 gap-4">
                <div className="flex min-w-0 flex-1 flex-col">
                    <DataTable
                        label="재고 목록"
                        columns={COLUMNS}
                        rowKey={(row) => `${row.warehouseCode}/${row.sku}`}
                        data={stocks.data}
                        isError={stocks.isError}
                        onRefresh={refresh}
                        list={list}
                        noResultHint="검색어를 바꾸거나 창고 · 상태 필터를 해제해 보세요."
                        onRowClick={select}
                        isRowSelected={(row) => row.sku === selectedRow?.sku && row.warehouseCode === selectedRow.warehouseCode}
                    />
                </div>
                {/* key: 다른 부품을 고르면 수정 중인 줄까지 처음부터(effect로 지우면 이전 부품의 수정 줄이 잠깐 보임) */}
                {selectedSku && (
                    <InventoryDetailPanel
                        key={selectedSku}
                        data={detail.data}
                        selectedWarehouseCode={selectedRow?.warehouseCode}
                        error={detail.error}
                        onRetry={() => void detail.refetch()}
                        onAdjust={canAdjust ? openAdjust : undefined}
                    />
                )}
            </div>
            {canAdjust && (
                <StockAdjustModal
                    key={adjusting.key}
                    open={adjusting.open}
                    initialItem={adjusting.item}
                    initialWarehouseCode={adjusting.warehouseCode}
                    onClose={() => setAdjusting((prev) => ({ ...prev, open: false }))}
                    outcomes={outcomes}
                    onOutcomeChange={changeOutcome}
                />
            )}
        </div>
    )
}

// 부품명만 너비를 비워 남은 폭을 갖고 나머지는 고정(행이 바뀌어도 열이 흔들리지 않게)
// 고정 폭은 가장 긴 시드 값이 들어가는 만큼
const COLUMNS: readonly Column<StockRow, StockSortField>[] = [
    {
        key: 'name',
        header: '부품명',
        sortField: 'name',
        tone: 'strong',
        render: (row) => (
            <>
                {row.itemName}
                {!row.itemActive && <span className="text-body text-text-hint"> (비활성)</span>}
            </>
        ),
    },
    { key: 'sku', header: 'SKU', sortField: 'sku', tone: 'muted', width: 148, render: (row) => row.sku },
    { key: 'warehouse', header: '창고', sortField: 'warehouse', width: 104, render: (row) => row.warehouseName },
    {
        key: 'currentQuantity',
        header: '현재고',
        sortField: 'currentQuantity',
        align: 'right',
        tone: 'strong',
        width: 64,
        render: (row) => formatNumber(row.currentQuantity),
    },
    {
        key: 'safetyStock',
        header: '안전재고',
        sortField: 'safetyStock',
        align: 'right',
        tone: 'muted',
        width: 76,
        // 부품 기본값이면 숫자 앞에 "기본"(숫자 끝이 오른쪽에 맞게)
        render: (row) => (
            <>
                {row.safetyStockSource === 'ITEM_DEFAULT' && <span className="mr-1.5 text-caption text-text-hint">기본</span>}
                {formatNumber(row.safetyStock)}
            </>
        ),
    },
    {
        key: 'status',
        header: '상태',
        sortField: 'status',
        width: 52,
        render: (row) => <StatusDot tone={STOCK_STATUS_TONE[row.status]}>{STOCK_STATUS_LABEL[row.status]}</StatusDot>,
    },
    {
        key: 'lastAdjustedAt',
        header: '최근 조정',
        sortField: 'lastAdjustedAt',
        align: 'right',
        tone: 'muted',
        width: 100,
        render: (row) => (row.lastAdjustedAt ? formatMonthDayTime(row.lastAdjustedAt) : '—'),
    },
]
