// SO-04 발주 목록(지점). 서버가 로그인 소속으로 걸러 줘서 지점 조건은 보내지 않음
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconCircleCheck, IconPlus } from '@tabler/icons-react'
import {
    salesOrderKeys,
    useSalesOrders,
    useSalesOrderSummary,
    useWarehouseName,
    type SalesOrderRow,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import {
    Button,
    DataTable,
    KpiTile,
    MultiSelect,
    PeriodFilter,
    ResetButton,
    RowMenu,
    SearchInput,
    TenancyChip,
    type Column,
    type RowMenuItem,
} from '@/shared/ui'
import {
    BRANCH_ORDER_LIST,
    SALES_ORDER_DEFAULT_STATUSES,
    SALES_ORDER_PERIOD,
    SALES_ORDER_STATUS_OPTIONS,
    kpiToneOf,
    statusesOf,
} from '../model/salesOrderList'
import { OrderStatusCell, TotalQuantityCell } from './orderListParts'
import { useOrderRowActions } from './useOrderRowActions'

export function BranchSalesOrderList({ branchCode }: { branchCode: string }) {
    const navigate = useNavigate()
    const user = useAuthStore((s) => s.user)
    const list = useListParams(BRANCH_ORDER_LIST)
    const statuses = statusesOf(list.params.statuses)
    const period = periodOf(list.params.startDate, list.params.endDate, SALES_ORDER_PERIOD)
    const { page, size, sort, direction, keyword } = list.params
    const orders = useSalesOrders({ page, size, sort, direction, keyword, statuses, ...period.query })
    const summary = useSalesOrderSummary()
    useLastPageFallback(list, orders)
    const warehouseName = useWarehouseName()

    // 목록과 숫자 상자를 함께 다시 받음. 발주 키 전체라 다른 페이지 캐시도 오래된 것으로 표시
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })

    // 숫자 상자를 누르면 그 상태만 남기고 검색어와 기간도 지움(상자는 최근 90일 전체라 남기면 건수가 달라짐)
    // 눌린 모양은 목록이 정확히 그 조건일 때만, 다시 누르면 기본 조건으로
    const noOtherFilters = !keyword && !period.query.startDate && !period.query.endDate
    const only = (status: SalesOrderStatus) => noOtherFilters && statuses?.length === 1 && statuses[0] === status
    const toggleStatus = (status: SalesOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const kpi = summary.data

    const branchLabel = warehouseName(branchCode) // 창고 목록을 못 받으면 코드
    const rowActions = useOrderRowActions({
        view: {
            dataUpdatedAt: orders.dataUpdatedAt,
            isError: orders.isError,
            isFetching: orders.isFetching,
            refetch: orders.refetch,
        },
        user,
        branchOf: () => ({ code: branchCode, label: branchLabel }), // 서버가 자기 지점 주문만 줘서 줄의 branchCode와 같음
    })
    // 메뉴가 주문별 잠금을 읽어서 렌더마다 만듦
    const columns = makeColumns(rowActions.menuItems)

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center gap-2.5">
                <h1 className="text-title text-text">발주 요청</h1>
                {/* 이름을 못 받으면 소속 코드 */}
                <TenancyChip type="BRANCH" label={branchLabel} />
                <Button onClick={() => navigate('/sales-orders/new')} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    발주 요청 등록
                </Button>
            </div>

            {/* 숫자 상자는 필터와 상관없이 최근 90일. 숫자 색은 상태 점과 같게 */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="전체 요청" value={kpi?.totalCount} isError={summary.isError} onRetry={refresh} onClick={() => list.resetFilters()} />
                <KpiTile
                    label="승인 대기"
                    value={kpi?.requestedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('REQUESTED')}
                    selected={only('REQUESTED')}
                    valueTone={kpiToneOf('BRANCH', 'REQUESTED', kpi?.requestedCount)}
                />
                <KpiTile
                    label="출고 대기"
                    value={kpi?.approvedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('APPROVED')}
                    selected={only('APPROVED')}
                    valueTone={kpiToneOf('BRANCH', 'APPROVED', kpi?.approvedCount)}
                />
                <KpiTile
                    label="도착 대기"
                    value={kpi?.shippedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('SHIPPED')}
                    selected={only('SHIPPED')}
                    valueTone={kpiToneOf('BRANCH', 'SHIPPED', kpi?.shippedCount)}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 조건을 지우면 아직 적용 전인 입력 글자도 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 검색"
                    placeholder="요청번호 · 부품 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                />
                {/* 처음엔 서버 기본(거절, 취소 제외)이 체크된 모양. 거절과 취소는 '전체'나 그 상태를 골라 봄 */}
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
                <PeriodFilter label="요청일" rule={SALES_ORDER_PERIOD} period={period} onChange={list.setFilters} />
                {/* 초기화: 검색, 필터를 모두 풀고 정렬은 둠. 기간은 기본 기간으로 */}
                <ResetButton onClick={() => list.resetFilters()} />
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
                onRowClick={(row) => navigate(`/sales-orders/${row.soNumber}`)}
                // 기본 조건이 최근 90일이라 0건이어도 이전 요청은 있을 수 있음
                emptyHint="최근 90일 기준"
                emptyAction={
                    <Button onClick={() => navigate('/sales-orders/new')} className="w-35">
                        발주 요청 등록
                    </Button>
                }
            />
            {rowActions.dialogs}
        </div>
    )
}

// 1440 기준 너비. 화면이 넓으면 ⋮ 말고 모든 열이 비율대로 늘어남(12/21, 전에는 늘려 둔 고정 폭과 도착 희망일이 남은 폭)
function makeColumns(
    menuItems: (row: SalesOrderRow) => RowMenuItem[],
): readonly Column<SalesOrderRow, 'requestedDate' | 'requestedDeliveryDate'>[] {
    return [
        {
            key: 'soNumber',
            header: '요청번호',
            tone: 'strong',
            width: 144,
            render: (row) => row.soNumber,
        },
        { key: 'requestedDate', header: '요청일', sortField: 'requestedDate', tone: 'muted', width: 120, render: (row) => row.requestedDate },
        {
            key: 'requestedDeliveryDate',
            header: '도착 희망일',
            sortField: 'requestedDeliveryDate',
            width: 120,
            render: (row) => row.requestedDeliveryDate ?? '—',
        },
        { key: 'lineCount', header: '품목 수', tone: 'strong', width: 72, render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            width: 112,
            render: (row) => <TotalQuantityCell row={row} />,
        },
        {
            key: 'status',
            header: '상태',
            width: 112,
            render: (row) => <OrderStatusCell row={row} side="BRANCH" />,
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            fixed: true,
            // 할 처리가 없는 줄(결과를 모르는 줄 포함)은 ⋮ 없음
            render: (row) => {
                const items = menuItems(row)
                return items.length > 0 && <RowMenu label={`${row.soNumber} 메뉴`} items={items} />
            },
        },
    ]
}
