// SO-04 발주 목록(지점) — 위쪽 숫자 4개 + 필터 줄(검색 · 상태 · 기간) + 발주 표 + 행 메뉴(⋮). Figma 18:309
// 자기 지점 발주 전체(다른 직원 작성분 포함) — 서버가 로그인 소속으로 거름(FR-SO-04, 지점 조건은 보내지 않음).
// 행 메뉴는 이동만(상세 · 도착 확인) — 승인된 요청의 취소는 SO-02 상세 PR에서 확인 모달 · CM-08과 함께 붙임(12/9 설계)
import { useMemo } from 'react'
import { Link, useNavigate, type NavigateFunction } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconCircleCheck, IconPlus } from '@tabler/icons-react'
import {
    SALES_ORDER_MAX_DAYS,
    salesOrderKeys,
    useSalesOrders,
    useSalesOrderSummary,
    useTenancyName,
    type SalesOrderRow,
    type SalesOrderStatus,
} from '@/shared/api'
import { addDays, formatNumber, seoulToday, useLastPageFallback, useListParams } from '@/shared/lib'
import { Button, DataTable, KpiTile, MultiSelect, RowMenu, SearchInput, StatusDot, TenancyChip, type Column } from '@/shared/ui'
import {
    BRANCH_ORDER_LIST,
    defaultFrom,
    periodOf,
    SALES_ORDER_STATUS_LABEL,
    SALES_ORDER_STATUS_OPTIONS,
    SALES_ORDER_STATUS_TONE,
    statusesOf,
} from '../model/salesOrderList'

export function BranchSalesOrderList({ branchCode }: { branchCode: string }) {
    const navigate = useNavigate()
    const list = useListParams(BRANCH_ORDER_LIST)
    const statuses = statusesOf(list.params.statuses)
    const period = periodOf(list.params.requestedFrom, list.params.requestedTo)
    const { page, size, sort, direction, keyword } = list.params
    const orders = useSalesOrders({ page, size, sort, direction, keyword, statuses, ...period.query })
    const summary = useSalesOrderSummary()
    useLastPageFallback(list, orders)
    const branchName = useTenancyName(branchCode)

    // [새로고침] · [다시 시도] — 목록과 숫자 상자를 함께(AC-13). 발주 키 전체라 다른 페이지 · 조건 캐시도 오래된 것으로 표시
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: salesOrderKeys.all })

    // 숫자 상자 — 누르면 목록을 그 상태'만'으로(검색어 · 기간도 지움: 상자 숫자는 최근 90일 전체라, 남기면 목록 건수와 달라짐 —
    // 목록 표 공통 6). 이미 그 상태만 보고 있으면 다시 눌러 풂 — 푸는 것도 '전체 요청'과 같은 기본 조건(거절 · 취소 제외)으로:
    // 상태만 빼면 그사이 넣은 검색어 · 기간이 남아 목록이 어느 상자 숫자와도 맞지 않음(PR #53 리뷰)
    const only = (status: SalesOrderStatus) => statuses?.length === 1 && statuses[0] === status
    const toggleStatus = (status: SalesOrderStatus) =>
        only(status) ? list.resetFilters() : list.resetFilters({ filters: { statuses: [status] } })
    const kpi = summary.data

    // 기간 칸 — 고른 날짜와 다른 칸에 보이는 날짜를 함께 씀(하나만 쓰면 빠진 쪽을 서버가 다시 채워 보던 날짜가 움직임).
    // 기본과 같은 쪽은 주소에서 뺌: 종료일 = 오늘이면 '오늘까지'(날마다 따라감), 시작일 = 종료일 − 89면 기본.
    // 칸의 min · max로 거꾸로 · 365일 초과는 고를 수 없음(오류 문구 없음 — 12/9 설계). 직접 친 값이 범위 밖이면 반영하지 않음
    const today = seoulToday()
    const fromMin = addDays(period.to, -(SALES_ORDER_MAX_DAYS - 1))
    const toMax = minDate(addDays(period.from, SALES_ORDER_MAX_DAYS - 1), today)
    const changePeriod = (from: string, to: string) => {
        if (from < fromMin || from > period.to || to < period.from || to > toMax) return
        list.setFilters({
            requestedFrom: from === defaultFrom(to) ? undefined : from,
            requestedTo: to === today ? undefined : to,
        })
    }

    const columns = useMemo(() => makeColumns(navigate), [navigate])

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석 — 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center gap-2.5">
                <h1 className="text-title text-text">발주 요청</h1>
                {/* 자기 지점 칩(화면 명세 SO-04 · Figma 445:2861) — 이름을 못 받으면 소속 코드 */}
                <TenancyChip type="BRANCH" label={branchName && branchName !== '—' ? branchName : branchCode} />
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
            <div className="flex shrink-0 items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화 · 숫자 상자로 조건을 지우면 아직 적용 전인 입력 글자도 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="요청번호 · 부품 검색"
                    placeholder="요청번호 · 부품 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="flex-1"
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
                <div role="group" aria-label="요청일 기간" className="flex shrink-0 items-center gap-1.5">
                    <input
                        type="date"
                        aria-label="요청일 시작"
                        value={period.from}
                        min={fromMin}
                        max={period.to}
                        onChange={(e) => changePeriod(e.target.value || defaultFrom(period.to), period.to)}
                        className={DATE_INPUT}
                    />
                    <span aria-hidden className="text-body text-text-secondary">
                        ~
                    </span>
                    <input
                        type="date"
                        aria-label="요청일 끝"
                        value={period.to}
                        min={period.from}
                        max={toMax}
                        onChange={(e) => changePeriod(period.from, e.target.value || today)}
                        className={DATE_INPUT}
                    />
                </div>
            </div>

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
        </div>
    )
}

// 날짜 칸 — 다른 입력칸과 같은 테두리 · 높이(Figma date-from · date-to 126 × 40)
const DATE_INPUT =
    'h-10 w-32 rounded-md border border-border-input bg-white px-3 text-body text-text focus-visible:border-primary focus-visible:outline-none'

const minDate = (a: string, b: string) => (a < b ? a : b)

// 7열(Figma 353:3474 — 요청번호 · 요청일 · 도착 희망일 · 품목 수 · 총 수량 · 상태 · ⋮). 정렬은 요청일 · 도착 희망일만.
// 너비는 도착 희망일만 비워 남은 폭을 갖게 함(DataTable table-fixed)
function makeColumns(navigate: NavigateFunction): readonly Column<SalesOrderRow, 'requestedAt' | 'desiredArrivalDate'>[] {
    return [
        {
            key: 'soNumber',
            header: '요청번호',
            tone: 'strong',
            className: 'w-64',
            // 상세로 가는 길 — 요청번호 링크 + 행 메뉴 '상세'. 줄 클릭은 안 씀(IV-01은 줄 클릭 = 패널에서 고르기라 기준이 갈려서, 12/9 설계)
            render: (row) => (
                <Link to={`/sales-orders/${row.soNumber}`} className="hover:underline">
                    {row.soNumber}
                </Link>
            ),
        },
        // 표는 날짜만(Figma) — 응답은 'yyyy-MM-dd HH:mm'
        { key: 'requestedAt', header: '요청일', sortField: 'requestedAt', tone: 'muted', className: 'w-48', render: (row) => row.requestedAt.slice(0, 10) },
        {
            key: 'desiredArrivalDate',
            header: '도착 희망일',
            sortField: 'desiredArrivalDate',
            render: (row) => row.desiredArrivalDate ?? '—',
        },
        { key: 'lineCount', header: '품목 수', align: 'right', tone: 'strong', className: 'w-24', render: (row) => formatNumber(row.lineCount) },
        {
            key: 'totalQuantity',
            header: '총 수량',
            align: 'right',
            className: 'w-40',
            // 단위가 하나면 "30 EA"(단위 12px 보조색), 섞이면 "—"(공통 규칙 '총 수량 표기')
            render: (row) =>
                row.totalQuantity === null ? (
                    <span className="text-text-hint">—</span>
                ) : (
                    <>
                        {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.unit}</span>
                    </>
                ),
        },
        {
            key: 'status',
            header: '상태',
            className: 'w-36 pl-10', // 총 수량(오른쪽 맞춤) 끝과 상태 점 사이를 띄움(Figma 약 100)
            render: (row) => <StatusDot tone={SALES_ORDER_STATUS_TONE[row.status]}>{SALES_ORDER_STATUS_LABEL[row.status]}</StatusDot>,
        },
        {
            key: 'menu',
            header: '',
            align: 'right',
            className: 'w-14',
            render: (row) => (
                <RowMenu
                    label={`${row.soNumber} 메뉴`}
                    items={[
                        { label: '상세', onSelect: () => navigate(`/sales-orders/${row.soNumber}`) },
                        // 출고됨: 도착 확인(→ SO-06, 지점장 · 직원 모두). 승인됨 취소는 SO-02 PR에서
                        ...(row.status === 'SHIPPED'
                            ? [{ label: '도착 확인', onSelect: () => navigate(`/sales-orders/${row.soNumber}/arrive`) }]
                            : []),
                    ]}
                />
            ),
        },
    ]
}
