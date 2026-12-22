// PO-01 구매 주문 목록(본사 세 역할). 줄을 누르면 상세, 확정, 취소, 입고는 상세에서(12/20).
// 상세에서 결과를 모른 처리는 목록에도 띠로 보여 주고, 열 때 결과 확인을 다시 시작함
import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconCircleCheck, IconClockExclamation, IconPlus, IconTruck } from '@tabler/icons-react'
import {
    purchaseOrderKeys,
    useActiveVendorOptions,
    usePurchaseOrders,
    usePurchaseOrderSummary,
    type PurchaseOrderRow,
    type PurchaseOrderSortField,
    type PurchaseOrderStatus,
} from '@/shared/api'
import { RecoveryNotice } from '@/features/order-recovery'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import {
    Button,
    DataTable,
    FilterToggle,
    KpiTile,
    MultiSelect,
    PeriodFilter,
    ResetButton,
    SearchInput,
    Select,
    StatusDot,
    TextAction,
    type Column,
    type SelectOption,
} from '@/shared/ui'
import {
    PURCHASE_ORDER_DEFAULT_STATUSES,
    PURCHASE_ORDER_LIST,
    PURCHASE_ORDER_PERIOD,
    PURCHASE_ORDER_STATUS_LABEL,
    PURCHASE_ORDER_STATUS_OPTIONS,
    PURCHASE_ORDER_STATUS_TONE,
    statusesOf,
} from '../model/purchaseOrderList'
import { usePurchaseOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL, actionsFor } from '../model/purchaseOrderActions'

export function PurchaseOrderListPage() {
    const navigate = useNavigate()
    const user = useAuthStore((s) => s.user)
    const list = useListParams(PURCHASE_ORDER_LIST)
    const delayed = list.params.delayed === 'true'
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

    // 숫자 상자가 눌린 모양은 목록이 그 상자 조건일 때만. 기간은 안 봄(12/21, 대시보드가 365일로 열어도 눌려 보이게)
    const noOtherFilters = !keyword && !vendorCode

    const orders = usePurchaseOrders({
        page,
        size,
        sort,
        direction,
        keyword,
        // 지연은 확정 중 예정일이 지난 것이라 상태를 안 골랐으면 statuses=CONFIRMED&delayed=true로 보냄(12/20)
        // 상태를 골랐으면 둘 다 맞는 주문만(확정을 뺀 상태와 지연을 같이 고르면 0건)
        statuses: statuses ?? (delayed ? ['CONFIRMED'] : undefined),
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
    const onlyDelayed = noOtherFilters && delayed && !statuses
    const toggleDelayed = () => (onlyDelayed ? list.resetFilters() : list.resetFilters({ filters: { delayed: 'true' } }))
    const kpi = summary.data

    const recovery = usePurchaseOrderRecovery({
        dataUpdatedAt: orders.dataUpdatedAt,
        isError: orders.isError,
        isFetching: orders.isFetching,
        refetch: orders.refetch,
    })
    // 결과를 모르는 주문은 [수정]도 숨김(수정 화면도 같은 잠금으로 막음)
    const canEdit = (row: PurchaseOrderRow) => user !== null && actionsFor(row.status, user).edit && !recovery.lockOf(row.poNumber)
    const goCreate = () => navigate('/purchase-orders/new')

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">구매 주문</h1>
                <Button onClick={goCreate} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    구매 등록
                </Button>
            </div>

            {/* 숫자 상자: 들어올 때 한 번, 필터와 상관없이 최근 기간. 숫자 색은 목록 상태 점과 같은 색(0건이면 검정) */}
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
                    valueTone={kpi && kpi.confirmedCount > 0 ? 'primary-vivid' : undefined}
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
                {/* key: 숫자 상자로 조건을 지우면 아직 적용 전인 입력 글자도 비움 */}
                <SearchInput
                    key={list.resetVersion}
                    label="주문번호 · 공급사 검색"
                    placeholder="주문번호 · 공급사 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                />
                {/* 처음엔 서버 기본(취소 제외)이 체크된 모양. 취소된 주문은 '전체'나 '취소됨'으로 봄 */}
                <MultiSelect
                    label="상태"
                    icon={IconCircleCheck}
                    values={statuses ?? []}
                    options={PURCHASE_ORDER_STATUS_OPTIONS}
                    onChange={(values) => list.setFilter('statuses', values)}
                    selectAll
                    defaultValues={PURCHASE_ORDER_DEFAULT_STATUSES}
                    emptyLabel="취소 제외"
                    className="w-50"
                />
                <FilterToggle
                    label="지연"
                    icon={IconClockExclamation}
                    pressed={delayed}
                    onChange={(on) => list.setFilter('delayed', on ? 'true' : undefined)}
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
                {/* 초기화: 검색, 필터를 모두 풀고 정렬은 둠. 기간은 기본 기간으로 */}
                <ResetButton onClick={() => list.resetFilters()} />
            </div>

            {/* 여러 개면 높이를 막고 안에서 스크롤(막지 않으면 띠가 늘수록 표만 줄어듦) */}
            {recovery.notices.length > 0 && (
                <div className="flex max-h-48 shrink-0 flex-col gap-2 overflow-y-auto">
                    {recovery.notices.map(({ orderNumber, lock }) => (
                        <RecoveryNotice
                            key={orderNumber}
                            lock={lock}
                            actionLabel={ACTION_LABEL[lock.action]}
                            subject="구매 주문"
                            orderNumber={orderNumber}
                            lockNote="확인될 때까지 이 주문의 [수정]과 처리 버튼을 잠급니다."
                            retrying={orders.isFetching}
                            onRetry={() => recovery.retry(orderNumber)}
                        />
                    ))}
                </div>
            )}
            <DataTable
                label="구매 주문 목록"
                // 렌더마다 만듦: [수정]이 주문별 잠금을 읽어서(한 페이지 20줄이라 비용 작음)
                columns={makeColumns(canEdit)}
                rowKey={(row) => row.poNumber}
                data={orders.data}
                isError={orders.isError}
                onRefresh={refresh}
                list={list}
                onRowClick={(row) => navigate(`/purchase-orders/${row.poNumber}`)}
                emptyAction={
                    <Button onClick={goCreate} className="w-35">
                        구매 등록
                    </Button>
                }
                // 기본 조건이 최근 기간이라 0건이어도 이전 주문은 있을 수 있음
                emptyHint="최근 90일 기준"
            />
        </div>
    )
}

// 화면이 넓으면 [수정] 말고 모든 열이 비율대로 늘어남(12/21)
function makeColumns(canEdit: (row: PurchaseOrderRow) => boolean): readonly Column<PurchaseOrderRow, PurchaseOrderSortField>[] {
    return [
        // 줄 고르기 버튼이 이 칸에 들어감(키보드로 상세 열기)
        { key: 'poNumber', header: '주문번호', tone: 'strong', width: 144, render: (row) => row.poNumber },
        // 주문할 때 저장한 공급사 이름
        { key: 'vendor', header: '공급사', width: 200, render: (row) => row.vendorName },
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
        { key: 'lineCount', header: '품목 수', tone: 'strong', width: 72, render: (row) => formatNumber(row.lineCount) },
        { key: 'totalQuantity', header: '총 수량', width: 112, render: (row) => <TotalQuantityCell row={row} /> },
        // 금액 단위는 머리에만. 오른쪽 맞춤과 여백은 부품 목록 단가와 같음(12/21)
        {
            key: 'totalAmount',
            header: '총금액 (원)',
            sortField: 'totalAmount',
            width: 128,
            align: 'right',
            className: 'pr-6',
            render: (row) => formatNumber(row.totalAmount),
        },
        {
            key: 'status',
            header: '상태',
            width: 136,
            render: (row) => (
                <span className="inline-flex items-center gap-2">
                    <StatusDot tone={PURCHASE_ORDER_STATUS_TONE[row.status]}>{PURCHASE_ORDER_STATUS_LABEL[row.status]}</StatusDot>
                    {/* 지연은 서버 상태가 아니라 확정 주문의 조건이라 상태는 그대로 두고 옆에 붙임 */}
                    {row.delayed && <span className="rounded border border-danger px-2 py-px text-label text-danger">지연</span>}
                </span>
            ),
        },
        // 수정은 임시저장만이라 그 줄에만. 상세를 거치지 않고 바로 수정 화면으로.
        {
            key: 'edit',
            header: '',
            align: 'right',
            width: 80,
            fixed: true,
            render: (row) =>
                canEdit(row) && (
                    <TextAction to={`/purchase-orders/${row.poNumber}/edit`} state={{ from: 'list' }} label={`${row.poNumber} 수정`}>
                        수정
                    </TextAction>
                ),
        },
    ]
}

// 도착 예정일: 임시저장은 비어 있을 수 있음. 지연이면 날짜도 빨갛게. 지연은 서버가 정한 delayed를 그대로 씀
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
