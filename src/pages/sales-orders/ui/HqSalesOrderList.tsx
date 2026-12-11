// SO-01 발주 목록(본사) — 위쪽 숫자 4개 + 필터 줄(검색 · 상태 · 지점 · 기간) + 발주 표 + 행 메뉴(⋮). Figma 18:1125
// SO-04(지점)와 같은 틀에 본사만의 것: 지점 필터 · 지연 숫자 상자 · 요청 지점 · 요청자 · 총 금액 열 · 총 수량 · 금액 정렬.
// 행 메뉴: 상세, 요청됨 승인 / 거절(ADMIN, HQ_MANAGER — 상세와 같은 확인 모달, 거절 사유 모달), 승인됨 출고 처리(→ SO-03).
// 처리와 결과 확인(CM-08)은 useOrderRowActions(#62)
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

    // 지점 필터 후보 · 요청 지점 이름 — 소속 목록(비활성 포함: 폐점 지점의 지난 발주도 이름으로 보이고 걸러 볼 수 있게).
    // 주소의 지점 코드가 후보에 없으면(손으로 고침) 소속 목록을 받은 뒤엔 조건에서 뺌 — 칸은 '전체'인데 목록만 걸러지지 않게.
    // 받기 전 · 실패면 주소 값 그대로 보냄(올바른 코드라면 받은 뒤에도 같은 조건이라 다시 요청하지 않음) — 그동안은 그 코드를
    // 임시 후보로 넣어 칸에 코드를 보임: 후보가 비면 칸이 '전체'인데 목록은 그 지점만 걸러져 있어서(PR #54 리뷰).
    // 요청 지점 열도 이름을 못 받으면 코드라 같은 기준
    // 지점 조건은 서버 이름대로 warehouseCode(지점 창고 코드 = 지점 소속 코드)
    const tenancies = useTenancies({ includeInactive: true })
    const urlWarehouseCode = list.params.warehouseCode
    const branchOptions = useMemo<SelectOption[]>(() => {
        if (!tenancies.data) return urlWarehouseCode ? [{ value: urlWarehouseCode, label: urlWarehouseCode }] : []
        return tenancies.data.filter((t) => t.tenancyType === 'BRANCH').map((t) => ({ value: t.tenancyCode, label: t.name }))
    }, [tenancies.data, urlWarehouseCode])
    const branchNames = useMemo(() => new Map(branchOptions.map((o) => [o.value, o.label])), [branchOptions])
    const warehouseCode = tenancies.data && urlWarehouseCode && !branchNames.has(urlWarehouseCode) ? undefined : urlWarehouseCode
    // 줄의 요청 지점 이름. 소속 목록을 못 받으면 코드(계정 블록 칩과 같은 기준), 줄에 지점이 없으면(확인 대기, 신다솔 ⑫) undefined
    const branchLabelOf = (row: SalesOrderRow) => (row.branchCode ? (branchNames.get(row.branchCode) ?? row.branchCode) : undefined)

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

    // [새로고침] · [다시 시도] — 목록과 숫자 상자를 함께(AC-13)
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })

    // 숫자 상자 — 누르면 목록을 그 조건'만'으로(검색어 · 지점 · 기간도 지움: 상자 숫자는 최근 90일 전체라 — SO-04와 같은 기준).
    // 눌린 모양은 '목록이 정확히 그 상자 조건'일 때만, 눌린 상자를 다시 누르면 기본 조건으로(SO-04와 같음, PR #53 · #54 리뷰).
    // 지연은 상태가 아니라 따로 켜는 조건(`delayed=true`, 백엔드 main에 아직 없어 실제 서버는 무시함 — 7장 신다솔 ⑭)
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
    // 렌더마다 만듦 — 메뉴가 주문별 잠금을 읽어서(한 페이지 20줄이라 비용 작음)
    const columns = makeColumns(branchLabelOf, rowActions.menuItems)

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석 — 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">발주 요청</h1>
            </div>

            {/* 숫자 상자 — 들어올 때 한 번, 필터와 상관없이 최근 90일(D-09). 1건 이상이면 강조: 승인 대기 주황 · 출고 대기 남색 · 지연 빨강(화면 명세 SO-01) */}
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

            {/* 필터 줄(Figma 353:3487) — 검색 · 상태 · 지점 · 기간. [초기화]는 Figma에 없음(검색 결과 없음이면 CM-03 [필터 초기화]) */}
            <div className="flex shrink-0 items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 · 지점 검색"
                    placeholder="요청번호 · 부품 · 지점 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="flex-1"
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
                // 기본 조건이 최근 90일이라 0건이어도 이전 요청은 있을 수 있음(SO-04와 같은 이유, 문구는 명세에 없어 정함)
                emptyHint="최근 90일 동안 들어온 발주 요청이 없습니다. 이전 요청은 기간을 넓혀 찾을 수 있습니다."
                noResultHint="검색어를 바꾸거나 상태 · 지점 · 기간 필터를 해제해 보세요."
            />
            {rowActions.dialogs}
        </div>
    )
}

// 10열(Figma 353:3505 — 요청번호 · 요청 지점 · 요청자 · 요청일 · 도착 희망일 · 품목 수 · 총 수량 · 총 금액 · 상태 · ⋮).
// 정렬은 요청일 · 총 수량 · 금액(화면 명세 SO-01). 너비는 요청자만 비워 남은 폭을 갖게 함(DataTable table-fixed)
// 지점, 요청자, 총 금액은 목록 줄에 아직 없을 수 있어(확인 대기, 신다솔 ⑫) 없으면 "—"(정렬은 서버가 해서 금액 정렬은 그대로 됨)
function makeColumns(
    branchLabelOf: (row: SalesOrderRow) => string | undefined,
    menuItems: (row: SalesOrderRow) => RowMenuItem[],
): readonly Column<SalesOrderRow, 'requestedDate' | 'totalQuantity' | 'totalAmount'>[] {
    return [
        { key: 'soNumber', header: '요청번호', tone: 'strong', className: 'w-36', render: (row) => <SoNumberLink row={row} /> },
        { key: 'branch', header: '요청 지점', className: 'w-40', render: (row) => branchLabelOf(row) ?? '—' },
        { key: 'requester', header: '요청자', render: requesterOf },
        { key: 'requestedDate', header: '요청일', sortField: 'requestedDate', tone: 'muted', className: 'w-30', render: (row) => row.requestedDate },
        { key: 'requestedDeliveryDate', header: '도착 희망일', className: 'w-28', render: (row) => row.requestedDeliveryDate ?? '—' },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', className: 'w-18', render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            sortField: 'totalQuantity',
            align: 'right',
            className: 'w-28',
            render: (row) => <TotalQuantityCell row={row} />,
        },
        {
            key: 'totalAmount',
            header: '총 금액',
            sortField: 'totalAmount',
            align: 'right',
            className: 'w-32',
            render: (row) => (row.totalAmount === undefined ? '—' : `₩${formatNumber(row.totalAmount)}`),
        },
        { key: 'status', header: '상태', className: 'w-28 pl-6', render: (row) => <OrderStatusCell row={row} /> },
        {
            key: 'menu',
            header: '',
            align: 'right',
            className: 'w-14',
            render: (row) => <RowMenu label={`${row.soNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}

// 요청자: 이름과 역할(전과 같은 표시, Figma 353:3505). 줄에 없으면(확인 대기, 신다솔 ⑫) "—"
const requesterOf = (row: SalesOrderRow) =>
    row.requesterName ? [row.requesterName, row.requesterRole && ROLE_LABEL[row.requesterRole]].filter(Boolean).join(' · ') : '—'
