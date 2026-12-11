// PO-01 구매 주문 목록(본사 세 역할): 위쪽 숫자 4개 + 필터 줄(검색, 상태, 공급사, 등록일 기간) + 구매 표 + 행 메뉴(⋮).
// SO-01 본사 목록과 같은 틀(설계 docs/designs/po-purchase-orders.md 3-1). 행 메뉴의 처리(확정, 취소, 입고 처리)와 결과 확인(CM-08)은
// usePurchaseOrderRowActions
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
    DELAYED_SORT,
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

    // 공급사 필터 후보: 활성 공급사 선택지(명세 PO-01, HQ_STAFF는 공급사 관리 목록 권한이 없어 이것을 씀).
    // 주소의 코드가 후보에 없으면(손으로 고침, 그사이 비활성) 선택지를 받은 뒤엔 조건에서 뺌: 칸은 '전체'인데 목록만 걸러지지 않게.
    // 받기 전이나 실패면 주소 값 그대로 보내고 그 코드를 임시 후보로 보임(SO-01 지점 필터와 같은 규칙, PR #54 리뷰)
    const vendors = useActiveVendorOptions()
    const urlVendorCode = list.params.vendorCode
    const vendorOptions = useMemo<SelectOption[]>(() => {
        if (!vendors.data) return urlVendorCode ? [{ value: urlVendorCode, label: urlVendorCode }] : []
        return vendors.data.map((v) => ({ value: v.vendorCode, label: v.name }))
    }, [vendors.data, urlVendorCode])
    const vendorCode =
        vendors.data && urlVendorCode && !vendors.data.some((v) => v.vendorCode === urlVendorCode) ? undefined : urlVendorCode

    // 숫자 상자의 눌린 모양: 목록이 정확히 그 상자 조건일 때만(검색어, 공급사, 기간이 없음, 아래 숫자 상자 주석)
    const noOtherFilters = !keyword && !vendorCode && !period.query.startDate && !period.query.endDate
    // 지연 조건은 필터 줄에 칸이 없어 지연 상자의 눌린 모양으로만 보임. 그래서 상자가 눌린 모양일 때(확정만, 다른 조건 없음)만 보냄:
    // 상자를 누른 뒤 상태, 공급사, 검색어, 기간을 바꾸면 상자는 풀리는데 보이지 않는 조건으로 목록만 걸러지지 않게
    // (위 공급사 코드와 같은 규칙, PR #82 리뷰). 주소의 delayed는 그대로 둠: 다시 확정만 남기고 조건을 지우면 상자가 눌린 모양으로 돌아옴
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

    // [새로고침], [다시 시도]: 목록과 숫자 상자를 함께(AC-13)
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: purchaseOrderKeys.all })

    // 숫자 상자: 누르면 목록을 그 조건'만'으로(검색어, 공급사, 기간도 지움. 상자 숫자는 최근 기간 전체라서, SO-01과 같은 기준).
    // 눌린 모양은 목록이 정확히 그 상자 조건일 때만, 눌린 상자를 다시 누르면 기본 조건으로.
    // 지연은 상태가 아니라 따로 켜는 조건이라 확정 상태와 예정일 오름차순을 같이 넣음(설계 5장 ③): 실제 서버는 delayed를 몰라
    // 확정 전체를 주지만 지연 주문이 위로 옴. 그래서 끌 때는 정렬도 기본으로. 지연 상자의 눌린 모양은 보내는 delayed와 같음(위 주석)
    const only = (status: PurchaseOrderStatus) => noOtherFilters && !delayed && statuses?.length === 1 && statuses[0] === status
    const toggleStatus = (status: PurchaseOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const toggleDelayed = () =>
        delayed
            ? list.resetFilters({ sort: true })
            : list.resetFilters({ filters: { delayed: 'true', statuses: ['CONFIRMED'] }, sort: DELAYED_SORT })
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
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석, 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">구매 주문</h1>
                <Button onClick={goCreate} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    구매 등록
                </Button>
            </div>

            {/* 숫자 상자: 들어올 때 한 번, 필터와 상관없이 최근 기간(D-09). 확정 대기 1건 이상은 주황, 지연 1건 이상은 빨강(화면 명세 PO-01) */}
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

            {/* 필터 줄: 검색, 상태, 공급사, 등록일 기간(SO-01과 같은 자리) */}
            <div className="flex shrink-0 items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: 숫자 상자로 조건을 지우면 아직 적용 전인 입력 글자도 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="주문번호, 공급사 검색"
                    placeholder="주문번호, 공급사 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="flex-1"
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
                // 렌더마다 만듦: 메뉴가 주문별 잠금을 읽어서(한 페이지 20줄이라 비용 작음, SO-01과 같음)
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
                // 기본 조건이 최근 기간이라 0건이어도 이전 주문은 있을 수 있음(SO와 같은 이유, 문구는 명세에 없어 정함)
                emptyHint="최근 90일 동안 등록한 구매 주문이 없습니다. 이전 주문은 기간을 넓혀 찾을 수 있습니다."
                noResultHint="검색어를 바꾸거나 상태, 공급사, 기간 필터를 해제해 보세요."
            />
            {rowActions.dialogs}
        </div>
    )
}

// 9열(설계 3-1: 주문번호, 공급사, 등록일, 도착 예정일, 품목 수, 총 수량, 총금액, 상태, ⋮). Figma 대조 때 바뀔 수 있음.
// 정렬은 등록일, 도착 예정일, 총금액(화면 명세 PO-01). 너비는 공급사만 비워 남은 폭을 갖게 함(DataTable table-fixed)
function makeColumns(menuItems: (row: PurchaseOrderRow) => RowMenuItem[]): readonly Column<PurchaseOrderRow, PurchaseOrderSortField>[] {
    return [
        {
            key: 'poNumber',
            header: '주문번호',
            tone: 'strong',
            className: 'w-36',
            // 상세로 가는 링크(+ 행 메뉴 '상세'). 명세는 '줄을 누르면 PO-03'이지만 줄 클릭은 안 씀: 발주 목록과 같은 기준(12/9 설계,
            // IV-01은 줄 클릭이 패널 고르기라 목록마다 뜻이 갈려서)
            render: (row) => (
                <Link to={`/purchase-orders/${row.poNumber}`} className="hover:underline">
                    {row.poNumber}
                </Link>
            ),
        },
        // 주문할 때 저장한 공급사 이름(서버 vendorName 스냅샷)
        { key: 'vendor', header: '공급사', render: (row) => row.vendorName },
        // 등록 일시의 날짜만. 실제 서버의 시드 주문은 등록 일시가 없어 "—"(handoff 7장 신다솔 ⑧)
        {
            key: 'createdAt',
            header: '등록일',
            sortField: 'createdAt',
            tone: 'muted',
            className: 'w-30',
            render: (row) => row.createdAt?.slice(0, 10) ?? '—',
        },
        {
            key: 'expectedArrivalDate',
            header: '도착 예정일',
            sortField: 'expectedArrivalDate',
            className: 'w-36',
            render: (row) => <ExpectedArrivalCell row={row} />,
        },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', className: 'w-18', render: (row) => formatNumber(row.lineCount) },
        { key: 'totalQuantity', header: '총 수량', align: 'right', className: 'w-28', render: (row) => <TotalQuantityCell row={row} /> },
        {
            key: 'totalAmount',
            header: '총금액',
            sortField: 'totalAmount',
            align: 'right',
            className: 'w-32',
            render: (row) => `₩${formatNumber(row.totalAmount)}`,
        },
        {
            key: 'status',
            header: '상태',
            className: 'w-28 pl-6',
            render: (row) => <StatusDot tone={PURCHASE_ORDER_STATUS_TONE[row.status]}>{PURCHASE_ORDER_STATUS_LABEL[row.status]}</StatusDot>,
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            className: 'w-14',
            render: (row) => <RowMenu label={`${row.poNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}

// 도착 예정일: 없으면 "—"(임시저장은 비어 있을 수 있음), 지연이면 빨간 글자와 "지연"(서버가 정한 delayed를 그대로 씀)
function ExpectedArrivalCell({ row }: { row: PurchaseOrderRow }) {
    if (!row.expectedArrivalDate) return <span className="text-text-hint">—</span>
    if (!row.delayed) return row.expectedArrivalDate
    return (
        <span className="text-danger">
            {row.expectedArrivalDate} <span className="text-label">지연</span>
        </span>
    )
}

// 총 수량: 단위가 하나면 "30 EA"(단위 12px 보조색), 섞이면 "—"(공통 규칙 '총 수량 표기', 발주 목록 TotalQuantityCell과 같은 모양)
function TotalQuantityCell({ row }: { row: PurchaseOrderRow }) {
    if (row.totalQuantity === null) return <span className="text-text-hint">—</span>
    return (
        <>
            {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.totalQuantityUnit}</span>
        </>
    )
}
