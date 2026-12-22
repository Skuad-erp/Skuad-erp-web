// SO-01 발주 목록(본사). 지점 목록에 없는 지점 필터, 지연(숫자 상자, 필터 버튼, 줄 배지), 요청 지점과 금액 열이 있음
// 행 메뉴(⋮)는 없음(12/21). 승인, 거절, 출고는 줄을 눌러 연 상세에서
import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck, IconClockExclamation } from '@tabler/icons-react'
import {
    salesOrderKeys,
    useSalesOrders,
    useSalesOrderSummary,
    useTenancies,
    useWarehouseName,
    type SalesOrderRow,
    type SalesOrderStatus,
} from '@/shared/api'
import { formatNumber, periodOf, seoulToday, useLastPageFallback, useListParams } from '@/shared/lib'
import {
    DataTable,
    FilterToggle,
    KpiTile,
    MultiSelect,
    PeriodFilter,
    ResetButton,
    SearchInput,
    Select,
    type Column,
    type SelectOption,
} from '@/shared/ui'
import { useOrderRecovery } from '../model/orderRecovery'
import {
    HQ_ORDER_LIST,
    SALES_ORDER_DEFAULT_STATUSES,
    SALES_ORDER_PERIOD,
    SALES_ORDER_STATUS_OPTIONS,
    isDelayed,
    kpiToneOf,
    statusesOf,
} from '../model/salesOrderList'
import { OrderRecoveryNotices } from './OrderRecoveryNotices'
import { OrderStatusCell, TotalQuantityCell } from './orderListParts'

export function HqSalesOrderList() {
    const navigate = useNavigate()
    const list = useListParams(HQ_ORDER_LIST)
    const period = periodOf(list.params.startDate, list.params.endDate, SALES_ORDER_PERIOD)
    // 지연은 상태와 따로 켜는 조건. 같이 고르면 둘 다 맞는 발주만(PO-01과 같음, 12/22)
    const delayed = list.params.delayed === 'true'
    const statuses = statusesOf(list.params.statuses)
    const { page, size, sort, direction, keyword } = list.params

    // 지점 후보는 비활성 소속도 포함(폐점 지점의 지난 발주도 이름으로 보이게)
    // 주소의 지점 코드가 후보에 없으면 받은 뒤 조건에서 뺌. 받기 전에는 그 코드를 임시 후보로 넣어 칸과 목록이 어긋나지 않게 함
    const tenancies = useTenancies({ includeInactive: true })
    const urlWarehouseCode = list.params.warehouseCode
    const branchOptions = useMemo<SelectOption[]>(() => {
        if (!tenancies.data) return urlWarehouseCode ? [{ value: urlWarehouseCode, label: urlWarehouseCode }] : []
        return tenancies.data.filter((t) => t.type === 'BRANCH').map((t) => ({ value: t.code, label: t.name }))
    }, [tenancies.data, urlWarehouseCode])
    const branchNames = useMemo(() => new Map(branchOptions.map((o) => [o.value, o.label])), [branchOptions])
    const warehouseCode = tenancies.data && urlWarehouseCode && !branchNames.has(urlWarehouseCode) ? undefined : urlWarehouseCode
    // 줄의 지점 이름은 다른 화면과 같은 창고 목록에서 찾음(못 받으면 코드)
    const warehouseName = useWarehouseName()
    const branchLabelOf = (row: SalesOrderRow) => warehouseName(row.branchCode)

    const orders = useSalesOrders({
        page,
        size,
        sort,
        direction,
        keyword,
        statuses,
        warehouseCode,
        ...period.query,
        delayed: delayed || undefined,
    })
    const summary = useSalesOrderSummary()
    useLastPageFallback(list, orders)

    // 목록과 숫자 상자를 함께 다시 받음
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })

    // 숫자 상자를 누르면 그 조건만 남기고, 다시 누르면 기본 조건으로
    // 눌린 모양은 기간을 안 봄(12/21). 대시보드 숫자는 기간 제한이 없어 이 목록을 365일로 여는데, 그때도 그 상자가 눌려 보이게
    const noOtherFilters = !keyword && !warehouseCode
    const only = (status: SalesOrderStatus) => noOtherFilters && !delayed && statuses?.length === 1 && statuses[0] === status
    const onlyDelayed = noOtherFilters && delayed && !statuses
    const toggleStatus = (status: SalesOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const toggleDelayed = () => (onlyDelayed ? list.resetFilters() : list.resetFilters({ filters: { delayed: 'true' } }))
    const kpi = summary.data

    // 상세에서 결과를 모르게 된 처리는 목록 위에도 띠로 보임
    const recovery = useOrderRecovery({
        dataUpdatedAt: orders.dataUpdatedAt,
        isError: orders.isError,
        isFetching: orders.isFetching,
        refetch: orders.refetch,
    })
    const columns = makeColumns(branchLabelOf, seoulToday())

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">발주 요청</h1>
            </div>

            {/* 숫자 상자는 필터와 상관없이 최근 90일. 숫자 색은 상태 점과 같게(지연은 상태가 아니라 빨강) */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="전체 요청" value={kpi?.totalCount} isError={summary.isError} onRetry={refresh} onClick={() => list.resetFilters()} />
                <KpiTile
                    label="승인 대기"
                    value={kpi?.requestedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('REQUESTED')}
                    selected={only('REQUESTED')}
                    valueTone={kpiToneOf('HQ', 'REQUESTED', kpi?.requestedCount)}
                />
                <KpiTile
                    label="출고 대기"
                    value={kpi?.approvedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('APPROVED')}
                    selected={only('APPROVED')}
                    valueTone={kpiToneOf('HQ', 'APPROVED', kpi?.approvedCount)}
                />
                <KpiTile
                    label="지연"
                    value={kpi?.delayedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={toggleDelayed}
                    selected={onlyDelayed}
                    valueTone={kpi && kpi.delayedCount > 0 ? 'danger' : undefined}
                />
            </div>

            {/* 필터 한 줄. 지연 버튼까지 1440에 넣으려고 검색칸만 줄어들고(최소 160) 나머지는 폭 고정(재고 이력과 같음) */}
            <div className="flex shrink-0 items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 · 지점 검색"
                    placeholder="요청번호 · 부품 · 지점 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                />
                <MultiSelect
                    label="상태"
                    icon={IconCircleCheck}
                    values={statuses ?? []}
                    options={SALES_ORDER_STATUS_OPTIONS}
                    onChange={(values) => list.setFilter('statuses', values)}
                    selectAll
                    defaultValues={SALES_ORDER_DEFAULT_STATUSES}
                    emptyLabel="거절 · 취소 제외"
                    className="w-50"
                />
                <FilterToggle
                    label="지연"
                    icon={IconClockExclamation}
                    pressed={delayed}
                    onChange={(on) => list.setFilter('delayed', on ? 'true' : undefined)}
                />
                <Select
                    label="지점"
                    icon={IconBuildingWarehouse}
                    value={warehouseCode}
                    options={branchOptions}
                    onChange={(value) => list.setFilter('warehouseCode', value)}
                    searchable // 지점이 80곳이 넘어 스크롤로 찾기 힘듦(12/20)
                    className="w-50"
                />
                <PeriodFilter label="요청일" rule={SALES_ORDER_PERIOD} period={period} onChange={list.setFilters} />
                {/* 초기화: 검색, 필터를 모두 풀고 정렬은 둠. 기간은 기본 기간으로 */}
                <ResetButton onClick={() => list.resetFilters()} />
            </div>

            <OrderRecoveryNotices recovery={recovery} retrying={orders.isFetching} />
            <DataTable
                label="발주 목록"
                columns={columns}
                rowKey={(row) => row.soNumber}
                data={orders.data}
                isError={orders.isError}
                onRefresh={refresh}
                list={list}
                onRowClick={(row) => navigate(`/sales-orders/${row.soNumber}`)}
                emptyHint="최근 90일 기준"
            />
        </div>
    )
}

// 화면이 넓으면 모든 열이 비율대로 늘어남(12/21). today는 지연 표시용(서울 기준 오늘)
function makeColumns(
    branchLabelOf: (row: SalesOrderRow) => string,
    today: string,
): readonly Column<SalesOrderRow, 'requestedDate' | 'totalQuantity' | 'totalAmount'>[] {
    return [
        { key: 'soNumber', header: '요청번호', tone: 'strong', width: 144, render: (row) => row.soNumber },
        { key: 'branch', header: '요청 지점', width: 160, render: (row) => branchLabelOf(row) },
        // 이름이 없는 시드 주문은 상세처럼 사번
        { key: 'requester', header: '요청자', width: 120, render: (row) => row.requesterName ?? row.requesterEmployeeNumber },
        { key: 'requestedDate', header: '요청일', sortField: 'requestedDate', tone: 'muted', width: 120, render: (row) => row.requestedDate },
        // 지연이면 날짜도 빨갛게(PO-01 도착 예정일과 같음)
        {
            key: 'requestedDeliveryDate',
            header: '도착 희망일',
            width: 112,
            render: (row) =>
                isDelayed(row, today) ? (
                    <span className="text-danger">{row.requestedDeliveryDate}</span>
                ) : (
                    (row.requestedDeliveryDate ?? '—')
                ),
        },
        { key: 'lineCount', header: '품목 수', tone: 'strong', width: 72, render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            sortField: 'totalQuantity',
            width: 112,
            render: (row) => <TotalQuantityCell row={row} />,
        },
        // 오른쪽 맞춤과 여백은 부품 목록 단가와 같음(12/21)
        {
            key: 'totalAmount',
            header: '총 금액 (원)',
            sortField: 'totalAmount',
            width: 128,
            align: 'right',
            className: 'pr-6',
            render: (row) => formatNumber(row.totalAmount),
        },
        // 지연은 서버 상태가 아니라 조건이라 상태는 그대로 두고 옆에 배지(PO-01과 같은 모양)
        {
            key: 'status',
            header: '상태',
            width: 136,
            render: (row) => (
                <span className="inline-flex items-center gap-2">
                    <OrderStatusCell row={row} side="HQ" />
                    {isDelayed(row, today) && <span className="rounded border border-danger px-2 py-px text-label text-danger">지연</span>}
                </span>
            ),
        },
    ]
}
