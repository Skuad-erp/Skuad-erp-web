// PO-01 구매 주문 목록(본사 세 역할). 행 메뉴의 처리와 결과 확인은 usePurchaseOrderRowActions
import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconCircleCheck, IconPlus, IconTruck } from '@tabler/icons-react'
import {
    purchaseOrderKeys,
    useActiveVendorOptions,
    usePurchaseOrders,
    usePurchaseOrderSummary,
    type PurchaseOrderRow,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import {
    Button,
    DataTable,
    KpiTile,
    MultiSelect,
    PeriodFilter,
    RowMenu,
    SearchInput,
    Select,
    StatusDot,
    type Column,
    type RowMenuItem,
    type SelectOption,
} from '@/shared/ui'
import {
    PURCHASE_ORDER_LIST,
    PURCHASE_ORDER_PERIOD,
    PURCHASE_ORDER_STATUS_LABEL,
    PURCHASE_ORDER_STATUS_OPTIONS,
    PURCHASE_ORDER_STATUS_TONE,
    statusesOf,
} from '../model/purchaseOrderList'
import { usePurchaseOrderRowActions } from './usePurchaseOrderRowActions'

export function PurchaseOrderListPage() {
    const navigate = useNavigate()
    const user = useAuthStore((s) => s.user)
    const list = useListParams(PURCHASE_ORDER_LIST)
    const statuses = statusesOf(list.params.statuses)
    const period = periodOf(list.params.startDate, list.params.endDate, PURCHASE_ORDER_PERIOD)
    const { page, size, sort, direction, keyword } = list.params

    // 공급사 필터 후보는 활성 공급사 선택지(HQ_STAFF는 공급사 관리 목록 권한이 없음).
    // 주소의 코드가 후보에 없으면 조건에서 뺌(칸은 '전체'인데 목록만 걸러지지 않게). 받기 전이나 실패면 주소 값 그대로
    const vendors = useActiveVendorOptions()
    const urlVendorCode = list.params.vendorCode
    const vendorOptions = useMemo<SelectOption[]>(() => {
        if (!vendors.data) return urlVendorCode ? [{ value: urlVendorCode, label: urlVendorCode }] : []
        return vendors.data.map((v) => ({ value: v.vendorCode, label: v.name }))
    }, [vendors.data, urlVendorCode])
    const vendorCode =
        vendors.data && urlVendorCode && !vendors.data.some((v) => v.vendorCode === urlVendorCode) ? undefined : urlVendorCode

    // 숫자 상자가 눌린 모양은 목록이 정확히 그 상자 조건일 때만
    const noOtherFilters = !keyword && !vendorCode && !period.query.startDate && !period.query.endDate
    // 지연은 필터 줄에 칸이 없어 상자가 눌린 모양일 때만 보냄(상자는 풀렸는데 보이지 않는 조건으로 목록이 걸러지지 않게).
    // 주소의 delayed는 그대로 둬서 조건을 다시 지우면 상자가 눌린 모양으로 돌아옴
    const delayed = list.params.delayed === 'true' && noOtherFilters && statuses?.length === 1 && statuses[0] === 'CONFIRMED'

    const orders = usePurchaseOrders({
        page,
        size,
        sort,
        direction,
        keyword,
        statuses,
        vendorCode,
        ...period.query,
        delayed: delayed || undefined,
    })
    const summary = usePurchaseOrderSummary()
    useLastPageFallback(list, orders)

    // [새로고침], [다시 시도]: 목록과 숫자 상자를 함께
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all })

    // 숫자 상자를 누르면 목록을 그 조건만으로(상자 숫자는 최근 기간 전체라 검색어, 공급사, 기간도 지움). 다시 누르면 기본 조건으로
    const only = (status: PurchaseOrderStatus) => noOtherFilters && !delayed && statuses?.length === 1 && statuses[0] === status
    const toggleStatus = (status: PurchaseOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const toggleDelayed = () =>
        delayed ? list.resetFilters() : list.resetFilters({ filters: { delayed: 'true', statuses: ['CONFIRMED'] } })
    const kpi = summary.data

    const rowActions = usePurchaseOrderRowActions({
        view: {
            dataUpdatedAt: orders.dataUpdatedAt,
            isError: orders.isError,
            isFetching: orders.isFetching,
            refetch: orders.refetch,
        },
        user,
    })
    const goCreate = () => navigate('/purchase-orders/new')

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">구매 주문</h1>
                <Button onClick={goCreate} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    구매 등록
                </Button>
            </div>

            {/* 숫자 상자: 들어올 때 한 번, 필터와 상관없이 최근 기간. 확정 대기가 있으면 주황, 지연이 있으면 빨강 */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="전체" value={kpi?.totalCount} isError={summary.isError} onRetry={refresh} onClick={() => list.resetFilters()} />
                <KpiTile
                    label="확정 대기"
                    value={kpi?.draftCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('DRAFT')}
                    selected={only('DRAFT')}
                    valueTone={kpi && kpi.draftCount > 0 ? 'warning' : undefined}
                />
                <KpiTile
                    label="도착 예정"
                    value={kpi?.confirmedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('CONFIRMED')}
                    selected={only('CONFIRMED')}
                />
                <KpiTile
                    label="지연"
                    value={kpi?.delayedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={toggleDelayed}
                    selected={delayed}
                    valueTone={kpi && kpi.delayedCount > 0 ? 'danger' : undefined}
                />
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 숫자 상자로 조건을 지우면 아직 적용 전인 입력 글자도 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="주문번호 · 공급사 검색"
                    placeholder="주문번호 · 공급사 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="min-w-50 flex-1"
                />
                {/* 아무것도 안 고르면 서버 기본(취소 제외). 취소된 주문은 여기서 골라 봄 */}
                <MultiSelect
                    label="상태"
                    icon={IconCircleCheck}
                    values={statuses ?? []}
                    options={PURCHASE_ORDER_STATUS_OPTIONS}
                    onChange={(values) => list.setFilter('statuses', values)}
                    emptyLabel="취소 제외"
                    className="w-50"
                />
                <Select
                    label="공급사"
                    icon={IconTruck}
                    value={vendorCode}
                    options={vendorOptions}
                    onChange={(value) => list.setFilter('vendorCode', value)}
                    className="w-50"
                />
                <PeriodFilter label="등록일" rule={PURCHASE_ORDER_PERIOD} period={period} onChange={list.setFilters} />
            </div>

            {rowActions.notices}
            <DataTable
                label="구매 주문 목록"
                // 렌더마다 만듦: 메뉴가 주문별 잠금을 읽어서(한 페이지 20줄이라 비용 작음)
                columns={makeColumns(rowActions.menuItems)}
                rowKey={(row) => row.poNumber}
                data={orders.data}
                isError={orders.isError}
                onRefresh={refresh}
                list={list}
                emptyAction={
                    <Button onClick={goCreate} className="w-35">
                        구매 등록
                    </Button>
                }
                // 기본 조건이 최근 기간이라 0건이어도 이전 주문은 있을 수 있음
                emptyHint="최근 90일 동안 등록한 구매 주문이 없습니다. 이전 주문은 기간을 넓혀 찾을 수 있습니다."
                noResultHint="검색어를 바꾸거나 상태, 공급사, 기간 필터를 해제해 보세요."
            />
            {rowActions.dialogs}
        </div>
    )
}

// 너비는 공급사만 비워 남은 폭을 갖게 함
function makeColumns(menuItems: (row: PurchaseOrderRow) => RowMenuItem[]): readonly Column<PurchaseOrderRow, PurchaseOrderSortField>[] {
    return [
        {
            key: 'poNumber',
            header: '주문번호',
            tone: 'strong',
            width: 144,
            // 상세로 가는 링크. 줄 클릭은 목록마다 뜻이 달라(재고 목록은 패널 고르기) 안 씀
            render: (row) => (
                <Link to={`/purchase-orders/${row.poNumber}`} className="hover:underline">
                    {row.poNumber}
                </Link>
            ),
        },
        // 주문할 때 저장한 공급사 이름
        { key: 'vendor', header: '공급사', render: (row) => row.vendorName },
        // 등록 일시의 날짜만. 시드 주문은 등록 일시가 없음
        {
            key: 'createdAt',
            header: '등록일',
            sortField: 'createdAt',
            tone: 'muted',
            width: 120,
            render: (row) => row.createdAt?.slice(0, 10) ?? '—',
        },
        {
            key: 'expectedArrivalDate',
            header: '도착 예정일',
            sortField: 'expectedArrivalDate',
            width: 120,
            render: (row) => <ExpectedArrivalCell row={row} />,
        },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', width: 72, render: (row) => formatNumber(row.lineCount) },
        { key: 'totalQuantity', header: '총 수량', align: 'right', width: 112, render: (row) => <TotalQuantityCell row={row} /> },
        {
            key: 'totalAmount',
            header: '총금액',
            sortField: 'totalAmount',
            align: 'right',
            width: 128,
            render: (row) => `₩${formatNumber(row.totalAmount)}`,
        },
        {
            key: 'status',
            header: '상태',
            width: 136,
            className: 'pl-6',
            render: (row) => (
                <span className="inline-flex items-center gap-2">
                    <StatusDot tone={PURCHASE_ORDER_STATUS_TONE[row.status]}>{PURCHASE_ORDER_STATUS_LABEL[row.status]}</StatusDot>
                    {/* 지연은 서버 상태가 아니라 확정 주문의 조건이라 상태는 그대로 두고 옆에 붙임 */}
                    {row.delayed && <span className="rounded border border-danger px-2 py-px text-label text-danger">지연</span>}
                </span>
            ),
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.poNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}

// 도착 예정일: 임시저장은 비어 있을 수 있음. 지연이면 날짜만 빨갛게('지연' 표는 상태 칸). 지연은 서버가 정한 delayed를 그대로 씀
function ExpectedArrivalCell({ row }: { row: PurchaseOrderRow }) {
    if (!row.expectedArrivalDate) return <span className="text-text-hint">—</span>
    return row.delayed ? <span className="text-danger">{row.expectedArrivalDate}</span> : row.expectedArrivalDate
}

// 총 수량: 단위가 하나면 '30 EA', 섞이면 null
function TotalQuantityCell({ row }: { row: PurchaseOrderRow }) {
    if (row.totalQuantity === null) return <span className="text-text-hint">—</span>
    return (
        <>
            {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.totalQuantityUnit}</span>
        </>
    )
}
