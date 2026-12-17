// SO-04 발주 목록(지점) — 위쪽 숫자 4개 + 필터 줄(검색 · 상태 · 기간) + 발주 표 + 행 메뉴(⋮). Figma 18:309
// 자기 지점 발주 전체(다른 직원 작성분 포함) — 서버가 로그인 소속으로 거름(FR-SO-04, 지점 조건은 보내지 않음).
// 행 메뉴: 상세, 출고됨 도착 확인(→ SO-06), 승인됨 구분선 / 취소(지점장은 지점 전체, 직원은 본인 작성분 — 상세와 같은 확인 모달).
// 처리와 결과 확인(CM-08)은 useOrderRowActions(#62)
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconCircleCheck, IconPlus } from '@tabler/icons-react'
import {
    salesOrderKeys,
    useSalesOrders,
    useSalesOrderSummary,
    useTenancyName,
    type SalesOrderRow,
    type SalesOrderStatus,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import { Button, DataTable, KpiTile, MultiSelect, PeriodFilter, RowMenu, SearchInput, TenancyChip, type Column, type RowMenuItem } from '@/shared/ui'
import { BRANCH_ORDER_LIST, SALES_ORDER_PERIOD, SALES_ORDER_STATUS_OPTIONS, statusesOf } from '../model/salesOrderList'
import { OrderStatusCell, SoNumberLink, TotalQuantityCell } from './orderListParts'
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
    const branchName = useTenancyName(branchCode)

    // [새로고침] · [다시 시도] — 목록과 숫자 상자를 함께(AC-13). 발주 키 전체라 다른 페이지 · 조건 캐시도 오래된 것으로 표시
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })

    // 숫자 상자 — 누르면 목록을 그 상태'만'으로(검색어 · 기간도 지움: 상자 숫자는 최근 90일 전체라, 남기면 목록 건수와 달라짐 —
    // 목록 표 공통 6). 눌린 모양은 '목록이 정확히 그 상자 조건'일 때만(다른 조건이 섞이면 풀린 모양 → 누르면 그 조건만 다시) —
    // 눌린 상자 = 목록 건수가 상자 숫자와 같음(PR #54 리뷰). 눌린 상자를 다시 누르면 '전체 요청'과 같은 기본 조건으로(PR #53 리뷰).
    // 정렬은 건수와 상관없어 보지 않음
    const noOtherFilters = !keyword && !period.query.startDate && !period.query.endDate
    const only = (status: SalesOrderStatus) => noOtherFilters && statuses?.length === 1 && statuses[0] === status
    const toggleStatus = (status: SalesOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const kpi = summary.data

    const branchLabel = branchName && branchName !== '—' ? branchName : branchCode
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
    // 렌더마다 만듦 — 메뉴가 주문별 잠금을 읽어서(한 페이지 20줄이라 비용 작음)
    const columns = makeColumns(rowActions.menuItems)

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석 — 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center gap-2.5">
                <h1 className="text-title text-text">발주 요청</h1>
                {/* 자기 지점 칩(화면 명세 SO-04 · Figma 445:2861) — 이름을 못 받으면 소속 코드 */}
                <TenancyChip type="BRANCH" label={branchLabel} />
                <Button onClick={() => navigate('/sales-orders/new')} className="ml-auto gap-1.5">
                    <IconPlus size={16} aria-hidden />
                    발주 요청 등록
                </Button>
            </div>

            {/* 숫자 상자 — 들어올 때 한 번, 필터와 상관없이 최근 90일(D-09). 도착 대기만 1건 이상이면 남색(지점이 할 일) */}
            <div className="grid shrink-0 auto-cols-fr grid-flow-col gap-4">
                <KpiTile label="전체 요청" value={kpi?.totalCount} isError={summary.isError} onRetry={refresh} onClick={() => list.resetFilters()} />
                <KpiTile
                    label="승인 대기"
                    value={kpi?.requestedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('REQUESTED')}
                    selected={only('REQUESTED')}
                />
                <KpiTile
                    label="출고 대기"
                    value={kpi?.approvedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('APPROVED')}
                    selected={only('APPROVED')}
                />
                <KpiTile
                    label="도착 대기"
                    value={kpi?.shippedCount}
                    isError={summary.isError}
                    onRetry={refresh}
                    onClick={() => toggleStatus('SHIPPED')}
                    selected={only('SHIPPED')}
                    valueTone={kpi && kpi.shippedCount > 0 ? 'primary' : undefined}
                />
            </div>

            {/* 필터 줄(Figma 353:3465) — 검색 · 상태 · 기간. [초기화]는 Figma에 없음(검색 결과 없음이면 CM-03 [필터 초기화]) */}
            <div className="flex shrink-0 flex-wrap items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화 · 숫자 상자로 조건을 지우면 아직 적용 전인 입력 글자도 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 검색"
                    placeholder="요청번호 · 부품 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="min-w-50 flex-1"
                />
                {/* 아무것도 안 고르면 서버 기본(거절 · 취소 제외) — 거절 · 취소는 여기서 골라 봄(별도 상태 탭 없음, 화면 명세 SO-04) */}
                <MultiSelect
                    label="상태"
                    icon={IconCircleCheck}
                    values={statuses ?? []}
                    options={SALES_ORDER_STATUS_OPTIONS}
                    onChange={(values) => list.setFilter('statuses', values)}
                    emptyLabel="거절 · 취소 제외"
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
                // 기본 조건이 최근 90일이라 0건이어도 이전 요청은 있을 수 있음 — '정말 없음'으로 읽히지 않게(문구는 명세에 없어 정함)
                emptyHint="최근 90일 동안 요청한 발주가 없습니다. 이전 요청은 기간을 넓혀 찾을 수 있습니다."
                emptyAction={
                    <Button onClick={() => navigate('/sales-orders/new')} className="w-35">
                        발주 요청 등록
                    </Button>
                }
                noResultHint="검색어를 바꾸거나 상태 · 기간 필터를 해제해 보세요."
            />
            {rowActions.dialogs}
        </div>
    )
}

// 7열(Figma 353:3474 — 요청번호 · 요청일 · 도착 희망일 · 품목 수 · 총 수량 · 상태 · ⋮). 정렬은 요청일 · 도착 희망일만.
// 너비는 도착 희망일만 비워 남은 폭을 갖게 함(DataTable table-fixed)
function makeColumns(
    menuItems: (row: SalesOrderRow) => RowMenuItem[],
): readonly Column<SalesOrderRow, 'requestedDate' | 'requestedDeliveryDate'>[] {
    return [
        {
            key: 'soNumber',
            header: '요청번호',
            tone: 'strong',
            width: 256,
            render: (row) => <SoNumberLink row={row} />,
        },
        { key: 'requestedDate', header: '요청일', sortField: 'requestedDate', tone: 'muted', width: 192, render: (row) => row.requestedDate },
        {
            key: 'requestedDeliveryDate',
            header: '도착 희망일',
            sortField: 'requestedDeliveryDate',
            render: (row) => row.requestedDeliveryDate ?? '—',
        },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', width: 96, render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            align: 'right',
            width: 160,
            render: (row) => <TotalQuantityCell row={row} />,
        },
        {
            key: 'status',
            header: '상태',
            width: 144,
            className: 'pl-10', // 총 수량(오른쪽 맞춤) 끝과 상태 점 사이를 띄움(Figma 약 100)
            render: (row) => <OrderStatusCell row={row} />,
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            width: 56,
            render: (row) => <RowMenu label={`${row.soNumber} 메뉴`} items={menuItems(row)} />,
        },
    ]
}
