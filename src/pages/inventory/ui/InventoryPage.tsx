// IV-01 재고 조회 — 위쪽 숫자 4개 + 필터 줄 + 재고 표(창고 × 부품). Figma IV-01
// 상세 패널(?selected=) · 창고별 안전재고 수정 · 재고 조정 버튼은 다음 PR(C · D · IV-02)
import { IconBuildingWarehouse, IconCircleCheck, IconRestore } from '@tabler/icons-react'
import { useStockSummary, useStocks, useWarehouseOptions, type StockRow, type StockSortField } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, useLastPageFallback, useListParams } from '@/shared/lib'
import { DataTable, KpiTile, MultiSelect, SearchInput, Select, StatusDot, type Column } from '@/shared/ui'
import { STOCK_LIST, STOCK_STATUS_LABEL, STOCK_STATUS_OPTIONS, STOCK_STATUS_TONE } from '../model/stockList'

export function InventoryPage() {
    const user = useAuthStore((s) => s.user)
    const isBranch = user?.tenancyType === 'BRANCH'
    const list = useListParams(STOCK_LIST)
    // 지점은 서버가 자기 지점으로 거름 → 창고 조건을 보내지 않음(주소에 다른 창고가 있어도 404가 나지 않게)
    const stocks = useStocks({ ...list.params, warehouseCodes: isBranch ? undefined : list.params.warehouseCodes })
    const summary = useStockSummary()
    const warehouses = useWarehouseOptions()
    useLastPageFallback(list, stocks)

    // [새로고침] · [다시 시도] — 표와 숫자 상자를 함께(서로 다른 시점의 값이 섞여 보이지 않게)
    const refresh = () => {
        void stocks.refetch()
        void summary.refetch()
    }

    // 숫자 상자를 누르면 상태 필터를 그 값으로, 이미 걸려 있으면 풀기(화면 명세 IV-01 '누르면 상태 필터가 그 값으로')
    const toggleStatus = (status: 'SHORTAGE' | 'OUT') => list.setFilter('status', list.params.status === status ? undefined : status)
    const kpi = summary.data

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석 — 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">재고 조회</h1>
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

            <div className="flex shrink-0 items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화(필터 줄 · CM-03)를 누르면 Enter 전 입력 글자까지 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 또는 SKU 검색"
                    maxLength={50}
                    value={list.params.keyword ?? ''}
                    onSearch={(keyword) => list.setFilter('keyword', keyword)}
                    className="flex-1"
                />
                {/* 지점은 자기 지점 고정 — 선택 목록을 기다리지 않고 소속 코드로 보여 줌(지점 소속 코드 = 지점 창고 코드) */}
                <MultiSelect
                    label="창고"
                    icon={IconBuildingWarehouse}
                    values={isBranch && user ? [user.tenancyCode] : (list.params.warehouseCodes ?? [])}
                    options={(warehouses.data ?? []).map((w) => ({ value: w.warehouseCode, label: w.name }))}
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
                <button
                    type="button"
                    onClick={list.resetFilters}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            <DataTable
                label="재고 목록"
                columns={COLUMNS}
                rowKey={(row) => `${row.warehouseCode}/${row.sku}`}
                data={stocks.data}
                isError={stocks.isError}
                onRefresh={refresh}
                list={list}
                noResultHint="검색어를 바꾸거나 창고 · 상태 필터를 해제해 보세요."
            />
        </div>
    )
}

// 7열(화면 명세 IV-01 — 상세 패널 자리 때문에 안전재고 대비 · 보관 위치는 뺌). 머리줄 이름은 Figma.
// 너비는 부품명만 비워 남은 폭을 갖게 하고 나머지는 고정 — 검색 · 필터로 행이 바뀌어도 열이 흔들리지 않게.
// 값은 가장 긴 시드 값(SKU 15자 · '부산 광안리지점' · 'yyyy-MM-dd HH:mm')이 들어가는 폭. 상세 패널이 붙으면(PR C) 다시 맞춤
const COLUMNS: readonly Column<StockRow, StockSortField>[] = [
    {
        key: 'itemName',
        header: '부품명',
        sortField: 'itemName',
        tone: 'strong',
        render: (row) => (
            <>
                {row.itemName}
                {!row.itemActive && <span className="text-body text-text-hint"> (비활성)</span>}
            </>
        ),
    },
    { key: 'sku', header: 'SKU', sortField: 'sku', tone: 'muted', className: 'w-44', render: (row) => row.sku },
    { key: 'warehouse', header: '창고', sortField: 'warehouseName', className: 'w-36', render: (row) => row.warehouseName },
    {
        key: 'currentStock',
        header: '현재고',
        sortField: 'currentStock',
        align: 'right',
        tone: 'strong',
        className: 'w-24',
        render: (row) => formatNumber(row.currentStock),
    },
    {
        key: 'safetyStock',
        header: '안전재고',
        sortField: 'appliedSafetyStock',
        align: 'right',
        tone: 'muted',
        className: 'w-28',
        // 부품 기본값을 쓰면 "기본"(화면 명세 IV-01) — 숫자 앞에 둬서 숫자 끝이 열 오른쪽에 맞게
        render: (row) => (
            <>
                {row.safetyStockSource === 'ITEM_DEFAULT' && <span className="mr-1.5 text-caption text-text-hint">기본</span>}
                {formatNumber(row.appliedSafetyStock)}
            </>
        ),
    },
    {
        key: 'status',
        header: '상태',
        sortField: 'status',
        className: 'w-24',
        render: (row) => <StatusDot tone={STOCK_STATUS_TONE[row.status]}>{STOCK_STATUS_LABEL[row.status]}</StatusDot>,
    },
    {
        key: 'lastAdjustedAt',
        header: '최근 조정',
        sortField: 'lastAdjustedAt',
        align: 'right',
        tone: 'muted',
        className: 'w-40',
        render: (row) => row.lastAdjustedAt ?? '—',
    },
]
