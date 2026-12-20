// IV-01 재고 조회: 숫자 상자, 필터 줄, 재고 표, 줄을 누르면 오른쪽에서 나오는 상세 패널(?selected=&selectedWarehouse=)
// 재고 조정 모달(IV-02)도 여기서 엶
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck } from '@tabler/icons-react'
import {
    MATCH_RATE_TARGET,
    stockKeys,
    useStockItemDetail,
    useStockSummary,
    useStocks,
    useStocktakeMatchRate,
    useWarehouseOptions,
    type StockRow,
    type StocktakeMatchRate,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ_MANAGERS, formatMonthDayTime, formatNumber, useLastPageFallback, useListParams, type Role } from '@/shared/lib'
import { DataTable, KpiTile, MultiSelect, ResetButton, SearchInput, Select, StatusDot, type Column } from '@/shared/ui'
import type { AdjustItem, AdjustOutcome, AdjustOutcomes } from '../model/stockAdjust'
import { STOCK_LIST, STOCK_STATUS_LABEL, STOCK_STATUS_OPTIONS, STOCK_STATUS_TONE, type StockListSort } from '../model/stockList'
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

    // 패널 부품: 주소의 SKU가 지금 페이지에 있을 때만(처음 들어오면 목록만). 렌더 중에 정하고 주소는 고치지 않음
    // (effect로 맞추면 조건을 바꿀 때마다 주소가 한 번 더 바뀜)
    const [searchParams, setSearchParams] = useSearchParams()
    const rows = stocks.data?.items ?? []
    const requested = searchParams.get('selected')
    const selectedSku = requested && rows.some((r) => r.sku === requested) ? requested : undefined
    // 고른 줄(창고 + 부품): 주소의 창고 줄이 있으면 그것, 없으면 그 부품의 첫 줄(창고 없는 주소, 필터로 빠진 창고)
    const requestedWarehouse = searchParams.get('selectedWarehouse')
    const selectedRow =
        rows.find((r) => r.sku === selectedSku && r.warehouseCode === requestedWarehouse) ?? rows.find((r) => r.sku === selectedSku)
    // 닫히는 동안에도 보던 부품을 그림(바로 비우면 빈 패널이 밀려 들어감). 다 닫히면 비워 상세 조회도 멈춤
    const [lastSku, setLastSku] = useState(selectedSku)
    if (selectedSku && selectedSku !== lastSku) setLastSku(selectedSku)
    useEffect(() => {
        if (selectedSku) return
        const timer = setTimeout(() => setLastSku(undefined), PANEL_SLIDE_MS)
        return () => clearTimeout(timer)
    }, [selectedSku])
    const panelSku = selectedSku ?? lastSku
    const detail = useStockItemDetail(panelSku)
    // 줄을 누르면 패널을 열고, 고른 줄을 다시 누르면 닫음. replace로 바꿈(뒤로 가기에 고른 줄마다 쌓이지 않게)
    const select = (row: StockRow) => {
        const same = row.sku === selectedRow?.sku && row.warehouseCode === selectedRow.warehouseCode
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev)
                if (same) {
                    next.delete('selected')
                    next.delete('selectedWarehouse')
                } else {
                    next.set('selected', row.sku)
                    next.set('selectedWarehouse', row.warehouseCode)
                }
                return next
            },
            { replace: true },
        )
    }

    // [새로고침], [다시 시도]: 재고 키 전체를 무효화(새로고침한 목록 옆에 다른 시점의 수량이 섞여 보이지 않게)
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: stockKeys.all })

    // 숫자 상자를 누르면 상태 필터를 그 값으로, 이미 걸려 있으면 풂
    const toggleStatus = (status: 'SHORTAGE' | 'OUT') => list.setFilter('status', list.params.status === status ? undefined : status)
    const kpi = summary.data

    // 재고 조정은 ADMIN, HQ_MANAGER만. 열 때마다 key를 올려 새로 만들고, 닫아도 남겨 둠(커서가 연 버튼으로 돌아가게)
    const canAdjust = user !== null && (HQ_MANAGERS as readonly Role[]).includes(user.role)
    // 실재고 일치율(KPI 2)도 같은 관리 권한만(서버 AD-API-03이 관리 권한)
    const matchRate = useStocktakeMatchRate(canAdjust)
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
        // 고른 줄의 부품과 창고를 미리 채워 현재고가 바로 보이게. 비활성 부품은 조정할 수 없어 채우지 않음
        // 창고는 조정 선택지(활성만)에 있을 때만. 비활성 창고 줄이면 부품만 채움
        const row = selectedRow
        const item = detail.data && row?.itemActive ? { sku: detail.data.sku, name: detail.data.itemName, unit: detail.data.unit } : null
        const warehouseCode = item && row && warehouses.data?.some((w) => w.code === row.warehouseCode) ? row.warehouseCode : null
        setAdjusting((prev) => ({ open: true, key: prev.key + 1, item, warehouseCode }))
    }

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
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
                {canAdjust && <MatchRateTile data={matchRate.data} isError={matchRate.isError} onRetry={() => void matchRate.refetch()} />}
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 초기화하면 적용 전 입력 글자와 300ms 타이머까지 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 · SKU 검색"
                    maxLength={50}
                    value={list.params.keyword ?? ''}
                    onSearch={(keyword, options) => list.setFilter('keyword', keyword, options)}
                />
                {/* 지점은 자기 지점 고정. 소속 코드가 곧 창고 코드라 선택 목록을 기다리지 않음 */}
                <MultiSelect
                    label="창고"
                    icon={IconBuildingWarehouse}
                    values={isBranch && user ? [user.tenancyCode] : (list.params.warehouseCodes ?? [])}
                    options={(warehouses.data ?? []).map((w) => ({ value: w.code, label: w.name }))}
                    onChange={(codes) => list.setFilter('warehouseCodes', codes)}
                    selectAll // 창고가 많아 '전체'에서 몇 곳만 빼기 쉽게(12/20)
                    searchable // 창고가 80곳이 넘어 이름으로 찾게(12/20)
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
                <ResetButton onClick={() => list.resetFilters()} />
            </div>

            {/* 고른 줄이 없으면(처음, 0건, 실패) 패널 없이 표가 폭 전체 */}
            <div className="flex min-h-0 flex-1">
                <div className="flex min-w-0 flex-1 flex-col">
                    <DataTable
                        label="재고 목록"
                        columns={COLUMNS}
                        rowKey={(row) => `${row.warehouseCode}/${row.sku}`}
                        data={stocks.data}
                        isError={stocks.isError}
                        onRefresh={refresh}
                        list={list}
                        onRowClick={select}
                        isRowSelected={(row) => row.sku === selectedRow?.sku && row.warehouseCode === selectedRow.warehouseCode}
                    />
                </div>
                {/* 폭을 0과 416(간격 16 + 패널 400) 사이로 바꿔 표가 같이 줄고 늘어남. 안쪽 폭은 고정이라 패널이 오른쪽으로 밀려 나감
                    닫힌 동안은 inert(나가는 중인 패널에 커서가 가지 않게) */}
                <div
                    inert={!selectedSku}
                    className={`flex shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                        selectedSku ? 'w-104' : 'w-0'
                    }`}
                >
                    <div className="flex w-104 shrink-0 pl-4">
                        {/* key: 다른 부품을 고르면 수정 중인 줄까지 처음부터(effect로 지우면 이전 부품의 수정 줄이 잠깐 보임) */}
                        {panelSku && (
                            <InventoryDetailPanel
                                key={panelSku}
                                data={detail.data}
                                selectedWarehouseCode={selectedRow?.warehouseCode}
                                error={detail.error}
                                onRetry={() => void detail.refetch()}
                                onAdjust={canAdjust ? openAdjust : undefined}
                            />
                        )}
                    </div>
                </div>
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

// 패널이 나오고 들어가는 시간(duration-300과 같게). 다 들어간 뒤 패널 내용을 비움
const PANEL_SLIDE_MS = 300

// 부품명만 너비를 비워 남은 폭을 갖고 나머지는 고정(행이 바뀌어도 열이 흔들리지 않게)
// 고정 폭은 가장 긴 시드 값이 들어가는 만큼
const COLUMNS: readonly Column<StockRow, StockListSort>[] = [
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
        tone: 'strong',
        width: 64,
        render: (row) => formatNumber(row.currentQuantity),
    },
    {
        key: 'safetyStock',
        header: '안전재고',
        sortField: 'safetyStock',
        tone: 'muted',
        width: 76,
        render: (row) => formatNumber(row.safetyStock),
    },
    {
        key: 'status',
        header: '상태',
        sortField: 'status',
        // 상태 글자(점 포함 42) 뒤에 조금 여유를 둠
        width: 56,
        render: (row) => <StatusDot tone={STOCK_STATUS_TONE[row.status]}>{STOCK_STATUS_LABEL[row.status]}</StatusDot>,
    },
    {
        key: 'lastAdjustedAt',
        header: '최근 조정',
        sortField: 'lastAdjustedAt',
        tone: 'muted',
        // 가장 긴 시각(12-28 08:08) 78에 칸 여백 22와 여유 4
        width: 104,
        render: (row) => (row.lastAdjustedAt ? formatMonthDayTime(row.lastAdjustedAt) : '—'),
    },
]

type MatchRateTileProps = { data: StocktakeMatchRate | undefined; isError: boolean; onRetry: () => void }

// 실재고 일치율(KPI 2, 12/21 팀 요청). 전체 기간. 목표 이상이면 초록, 아래면 주황
// 실사 0건이면 일치율이 null이라 0%로 보이지 않게 '—'와 '실사 기록 없음'
function MatchRateTile({ data, isError, onRetry }: MatchRateTileProps) {
    const rate = data ? data.matchRate : undefined
    return (
        <KpiTile
            label={`실사 일치율 (목표 ${MATCH_RATE_TARGET}%)`}
            value={rate}
            format={(value) => `${value.toFixed(1)}%`}
            valueTone={typeof rate === 'number' ? (rate >= MATCH_RATE_TARGET ? 'success' : 'warning') : undefined}
            isError={isError}
            onRetry={onRetry}
            aside={
                data && (
                    // 아래쪽 맞춤: 큰 숫자와 같은 줄에 두어 위 이름표와 떨어지게
                    <span className="flex shrink-0 flex-col items-end gap-1 self-end text-caption text-text-secondary">
                        {data.stocktakeCount === 0 ? (
                            '실사 기록 없음'
                        ) : (
                            <>
                                <span>실사 {formatNumber(data.stocktakeCount)}건</span>
                                <span>일치 {formatNumber(data.matchedCount)}건</span>
                            </>
                        )}
                    </span>
                )
            }
        />
    )
}
