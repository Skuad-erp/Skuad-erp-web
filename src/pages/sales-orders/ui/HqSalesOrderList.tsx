// SO-01 발주 목록(본사). 지점 목록에 없는 지점 필터, 지연 숫자 상자, 요청 지점과 금액 열이 있음
import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck } from '@tabler/icons-react'
import {
    salesOrderKeys,
    useSalesOrders,
    useSalesOrderSummary,
    useTenancies,
    type SalesOrderRow,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, periodOf, ROLE_LABEL, useLastPageFallback, useListParams } from '@/shared/lib'
import { DataTable, KpiTile, MultiSelect, PeriodFilter, RowMenu, SearchInput, Select, type Column, type RowMenuItem, type SelectOption } from '@/shared/ui'
import { HQ_ORDER_LIST, SALES_ORDER_PERIOD, SALES_ORDER_STATUS_OPTIONS, statusesOf } from '../model/salesOrderList'
import { OrderStatusCell, SoNumberLink, TotalQuantityCell } from './orderListParts'
import { useOrderRowActions } from './useOrderRowActions'

export function HqSalesOrderList() {
    const user = useAuthStore((s) => s.user)
    const list = useListParams(HQ_ORDER_LIST)
    const statuses = statusesOf(list.params.statuses)
    const period = periodOf(list.params.startDate, list.params.endDate, SALES_ORDER_PERIOD)
    const delayed = list.params.delayed === 'true'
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
    // 소속 목록을 못 받으면 코드
    const branchLabelOf = (row: SalesOrderRow) => branchNames.get(row.branchCode) ?? row.branchCode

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

    // 숫자 상자를 누르면 그 조건만 남기고, 다시 누르면 기본 조건으로. 지연은 상태와 따로 켜는 조건
    // TODO: 서버 확정 전 가정(delayed=true, 지금 서버는 무시함)
    const noOtherFilters = !keyword && !warehouseCode && !period.query.startDate && !period.query.endDate
    const only = (status: SalesOrderStatus) => noOtherFilters && !delayed && statuses?.length === 1 && statuses[0] === status
    const onlyDelayed = noOtherFilters && delayed && !statuses
    const toggleStatus = (status: SalesOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const toggleDelayed = () => (onlyDelayed ? list.resetFilters() : list.resetFilters({ filters: { delayed: 'true' } }))
    const kpi = summary.data

    const rowActions = useOrderRowActions({
        view: {
            dataUpdatedAt: orders.dataUpdatedAt,
            isError: orders.isError,
            isFetching: orders.isFetching,
            refetch: orders.refetch,
        },
        user,
        branchOf: (row) => ({ code: row.branchCode, label: branchLabelOf(row) }),
    })
    // 메뉴가 주문별 잠금을 읽어서 렌더마다 만듦
    const columns = makeColumns(branchLabelOf, rowActions.menuItems)

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">발주 요청</h1>
            </div>

            {/* 숫자 상자는 필터와 상관없이 최근 90일 */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="전체 요청" value={kpi?.totalCount} isError={summary.isError} onRetry={refresh} onClick={() => list.resetFilters()} />
                <KpiTile
                    label="승인 대기"
                    value={kpi?.requestedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('REQUESTED')}
                    selected={only('REQUESTED')}
                    valueTone={kpi && kpi.requestedCount > 0 ? 'warning' : undefined}
                />
                <KpiTile
                    label="출고 대기"
                    value={kpi?.approvedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('APPROVED')}
                    selected={only('APPROVED')}
                    valueTone={kpi && kpi.approvedCount > 0 ? 'primary' : undefined}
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

            <div className="flex shrink-0 flex-wrap items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 · 지점 검색"
                    placeholder="요청번호 · 부품 · 지점 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="min-w-50 flex-1"
                />
                <MultiSelect
                    label="상태"
                    icon={IconCircleCheck}
                    values={statuses ?? []}
                    options={SALES_ORDER_STATUS_OPTIONS}
                    onChange={(values) => list.setFilter('statuses', values)}
                    emptyLabel="거절 · 취소 제외"
                    className="w-50"
                />
                <Select
                    label="지점"
                    icon={IconBuildingWarehouse}
                    value={warehouseCode}
                    options={branchOptions}
                    onChange={(value) => list.setFilter('warehouseCode', value)}
                    className="w-50"
                />
                <PeriodFilter label="요청일" rule={SALES_ORDER_PERIOD} period={period} onChange={list.setFilters} />
            </div>

            {rowActions.notices}
            <DataTable
                label="발주 목록"
                columns={columns}
                rowKey={(row) => row.soNumber}
                data={orders.data}
                isError={orders.isError}
                onRefresh={refresh}
                list={list}
                emptyHint="최근 90일 동안 들어온 발주 요청이 없습니다. 이전 요청은 기간을 넓혀 찾을 수 있습니다."
                noResultHint="검색어를 바꾸거나 상태 · 지점 · 기간 필터를 해제해 보세요."
            />
            {rowActions.dialogs}
        </div>
    )
}

// 너비는 요청자만 비워 남은 폭을 갖게 함
function makeColumns(
    branchLabelOf: (row: SalesOrderRow) => string,
    menuItems: (row: SalesOrderRow) => RowMenuItem[],
): readonly Column<SalesOrderRow, 'requestedDate' | 'totalQuantity' | 'totalAmount'>[] {
    return [
        { key: 'soNumber', header: '요청번호', tone: 'strong', width: 144, render: (row) => <SoNumberLink row={row} /> },
        { key: 'branch', header: '요청 지점', width: 160, render: (row) => branchLabelOf(row) },
        { key: 'requester', header: '요청자', render: requesterOf },
        { key: 'requestedDate', header: '요청일', sortField: 'requestedDate', tone: 'muted', width: 120, render: (row) => row.requestedDate },
        { key: 'requestedDeliveryDate', header: '도착 희망일', width: 112, render: (row) => row.requestedDeliveryDate ?? '—' },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', width: 72, render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            sortField: 'totalQuantity',
            align: 'right',
            width: 112,
            render: (row) => <TotalQuantityCell row={row} />,
        },
        {
            key: 'totalAmount',
            header: '총 금액',
            sortField: 'totalAmount',
            align: 'right',
            width: 128,
            render: (row) => `₩${formatNumber(row.totalAmount)}`,
        },
        { key: 'status', header: '상태', width: 112, className: 'pl-6', render: (row) => <OrderStatusCell row={row} /> },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.soNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}

// 이름이 없으면(시드 주문) 빈 표시, 역할이 없으면(자동 발주) 이름만
const requesterOf = (row: SalesOrderRow) =>
    row.requesterName ? [row.requesterName, row.requesterRole && ROLE_LABEL[row.requesterRole]].filter(Boolean).join(' · ') : '—'
