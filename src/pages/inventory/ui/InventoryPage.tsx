// IV-01 재고 조회 — 위쪽 숫자 4개 + 필터 줄 + 재고 표(창고 × 부품) + 오른쪽 상세 패널(?selected=). Figma IV-01
// 창고별 안전재고 수정은 상세 패널 안, 재고 조정(IV-02)은 패널 아래 버튼으로 여는 모달(StockAdjustModal, 이 페이지가 가짐)
import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { IconBuildingWarehouse, IconCircleCheck, IconRestore, IconSortAscending } from '@tabler/icons-react'
import { stockKeys, useStockItemDetail, useStockSummary, useStocks, useWarehouseOptions, type StockRow, type StockSortField } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { HQ_MANAGERS, formatMonthDayTime, formatNumber, useLastPageFallback, useListParams, type Role } from '@/shared/lib'
import { DataTable, KpiTile, MultiSelect, SearchInput, Select, StatusDot, type Column } from '@/shared/ui'
import type { AdjustItem, AdjustOutcome, AdjustOutcomes } from '../model/stockAdjust'
import { STOCK_LIST, STOCK_STATUS_LABEL, STOCK_STATUS_OPTIONS, STOCK_STATUS_TONE } from '../model/stockList'
import { InventoryDetailPanel } from './InventoryDetailPanel'
import { StockAdjustModal } from './StockAdjustModal'

export function InventoryPage() {
    const user = useAuthStore((s) => s.user)
    const isBranch = user?.tenancyType === 'BRANCH'
    const list = useListParams(STOCK_LIST)
    // 지점은 서버가 자기 지점으로 거름 → 창고 조건을 보내지 않음(주소에 다른 창고가 있어도 404가 나지 않게)
    const stocks = useStocks({ ...list.params, warehouseCodes: isBranch ? undefined : list.params.warehouseCodes })
    const summary = useStockSummary()
    const warehouses = useWarehouseOptions()
    useLastPageFallback(list, stocks)

    // 상세 패널의 부품 — 주소(?selected=SKU)의 부품이 지금 페이지에 있으면 그것, 없으면 첫 줄(Figma 동작 설명 5
    // '처음엔 첫 줄 · 필터 · 페이지가 바뀌어 그 줄이 없으면 첫 줄'). 렌더 중에 정하고 주소는 고치지 않음 —
    // effect로 주소를 맞추면 조건을 바꿀 때마다 주소가 한 번 더 바뀌고, 뒤로 가기로 돌아오면 원래 고른 부품이 다시 보임
    const [searchParams, setSearchParams] = useSearchParams()
    const rows = stocks.data?.items ?? []
    const requested = searchParams.get('selected')
    const selectedSku = rows.some((r) => r.sku === requested) ? (requested ?? undefined) : rows[0]?.sku
    const detail = useStockItemDetail(selectedSku)
    // 줄을 누름 — 다른 조건(검색 · 필터 · 페이지)은 그대로, history는 replace(뒤로 가기에 고른 줄마다 쌓이지 않게, 설계 2장)
    const select = (row: StockRow) =>
        setSearchParams(
            (prev) => {
                const next = new URLSearchParams(prev)
                next.set('selected', row.sku)
                return next
            },
            { replace: true },
        )

    // [새로고침] · [다시 시도] — 재고 키 전체를 무효화: 보이는 표 · 숫자 상자 · 상세 패널은 바로 다시 요청하고,
    // 전에 본 다른 부품 상세 · 다른 페이지는 오래된 것으로 표시 → 다음에 열 때 다시 요청(30초 staleTime 안이라도
    // 새로고침한 목록 옆에 이전 수량이 보이지 않게, PR #21 리뷰). 서로 다른 시점의 값이 섞여 보이지 않게
    const queryClient = useQueryClient()
    const refresh = () => void queryClient.invalidateQueries({ queryKey: stockKeys.all })

    // 숫자 상자를 누르면 상태 필터를 그 값으로, 이미 걸려 있으면 풀기(화면 명세 IV-01 '누르면 상태 필터가 그 값으로')
    const toggleStatus = (status: 'SHORTAGE' | 'OUT') => list.setFilter('status', list.params.status === status ? undefined : status)
    const kpi = summary.data

    // 재고 조정(IV-02) — ADMIN, HQ_MANAGER만(FR-AD-01, AC-08 'HQ_STAFF 403'). 열 때마다 key를 올려 모달을 새로 만듦(입력 버림).
    // 닫을 때 없애지 않음: 열린 dialog가 DOM에서 빠지면 커서가 연 버튼으로 돌아가지 않음(거절 모달과 같음)
    const canAdjust = user !== null && (HQ_MANAGERS as readonly Role[]).includes(user.role)
    const [adjusting, setAdjusting] = useState<{ open: boolean; key: number; item: AdjustItem | null }>({ open: false, key: 0, item: null })
    // 닫힌 뒤 커서가 갈 곳을 잃으면 제목으로(PR #99 리뷰). 조정으로 그 부품이 목록에서 빠지면(상태 필터 '부족'에서 증가 조정 등)
    // 패널이 다른 부품으로 바뀌어 연 버튼이 없어지고, dialog는 돌아갈 곳이 없어 커서를 body에 둠. 버튼이 남아 있으면 브라우저 기본 복귀 그대로.
    // 자식(Modal)의 effect가 먼저 돌아 dialog가 이미 닫힌 뒤라 여기서 보면 됨
    const headingRef = useRef<HTMLHeadingElement>(null)
    // 결과를 모르는 조정(재고별). 모달 안에 두면 다시 열 때(key가 바뀜) 사라져 잠금이 풀림(PR #99 리뷰) — 그래서 모달 밖에.
    // 전역 저장소가 아니라 이 페이지 상태: 조정 모달은 IV-01에서만 열리고, 전역 클라이언트 상태는 로그인 정보 하나(CLAUDE.md).
    // 페이지를 떠나면 사라짐 — 그 뒤의 재제출은 서버가 알아봐야 함(handoff 7장 길선아 ⑤)
    const [outcomes, setOutcomes] = useState<AdjustOutcomes>({})
    const changeOutcome = (key: string, outcome: AdjustOutcome | null) =>
        setOutcomes((prev) => {
            const next = { ...prev }
            if (outcome) next[key] = outcome
            else delete next[key]
            return next
        })
    useEffect(() => {
        if (!adjusting.open && adjusting.key > 0 && (document.activeElement === null || document.activeElement === document.body))
            headingRef.current?.focus()
    }, [adjusting.open, adjusting.key])
    const openAdjust = () => {
        // 패널 부품이 활성일 때만 미리 채움(F-18 활성 부품만 후보). 부품 상세에는 활성 여부가 없어 목록 줄에서 읽음
        const row = rows.find((r) => r.sku === selectedSku)
        const item = detail.data && row?.itemActive ? { sku: detail.data.sku, name: detail.data.itemName, unit: detail.data.unit } : null
        setAdjusting((prev) => ({ open: true, key: prev.key + 1, item }))
    }
    const byRatio = list.params.sort === 'safetyRatio'

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석 — 바깥은 flex h-screen flex-col)
        // min-w-250(1000): 표 상자 최소 520(쪽 번호 '1 … 41'과 페이지당이 겹치지 않는 폭) + 간격 16 + 상세 패널 400 + 좌우 여백 64.
        // 첫 줄을 늘 골라 패널이 거의 항상 열려 있어서, 창이 1220보다 좁으면 표를 더 줄이지 않고 화면이 가로 스크롤(12/16)
        <div className="flex h-screen min-w-250 flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 ref={headingRef} tabIndex={-1} className="text-title text-text outline-none">
                    재고 조회
                </h1>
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

            <div className="flex shrink-0 flex-wrap items-center gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key — 초기화(필터 줄 · CM-03)를 누르면 아직 적용 전인 입력 글자와 300ms 타이머까지 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 또는 SKU 검색"
                    maxLength={50}
                    value={list.params.keyword ?? ''}
                    onSearch={(keyword, options) => list.setFilter('keyword', keyword, options)}
                    className="min-w-50 flex-1"
                />
                {/* 지점은 자기 지점 고정 — 선택 목록을 기다리지 않고 소속 코드로 보여 줌(지점 소속 코드 = 지점 창고 코드) */}
                <MultiSelect
                    label="창고"
                    icon={IconBuildingWarehouse}
                    values={isBranch && user ? [user.tenancyCode] : (list.params.warehouseCodes ?? [])}
                    options={(warehouses.data ?? []).map((w) => ({ value: w.code, label: w.name }))}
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
                {/* 안전재고 대비순(12/8 길선아 협의 E-1) — 열이 없어 머리줄로 고를 수 없는 서버 정렬이라 토글 버튼.
                    누르면 가장 급한 것부터(오름차순) · 1페이지, 다시 누르면 기본 정렬. 머리줄로 다른 정렬을 고르면 sort가
                    바뀌어 저절로 꺼짐. 켜진 모양은 사이드바 '선택됨'과 같은 토큰. Figma에 없는 버튼 — 화면 명세에만 적음 */}
                <button
                    type="button"
                    aria-pressed={byRatio}
                    onClick={() => list.setSort(byRatio ? null : { sort: 'safetyRatio', direction: 'asc' })}
                    className={`flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-3 text-body ${
                        byRatio ? 'border-primary bg-nav-selected text-primary' : 'border-border-input bg-white text-text'
                    }`}
                >
                    <IconSortAscending size={16} aria-hidden />
                    안전재고 대비순
                </button>
                {/* 초기화 — 검색 · 필터만 지우고 정렬은 둠(목록 공통). 안전재고 대비순이 켜져 있으면 그것도 끔(같은 주소 변경 한 번) */}
                <button
                    type="button"
                    onClick={() => list.resetFilters({ sort: byRatio })}
                    className="flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-border-input bg-white text-body text-text"
                >
                    <IconRestore size={16} aria-hidden />
                    초기화
                </button>
            </div>

            {/* 표(Figma 740px) + 상세 패널(400px). 표 상자는 행만큼(목록 표 공통), 패널은 남은 높이 전체.
                목록이 0건 · 실패면 고를 줄이 없어 패널을 그리지 않고 표가 폭 전체(빈 패널 문구는 Figma에 없음) */}
            <div className="flex min-h-0 flex-1 gap-4">
                <div className="flex min-w-0 flex-1 flex-col">
                    <DataTable
                        label="재고 목록"
                        columns={COLUMNS}
                        rowKey={(row) => `${row.warehouseCode}/${row.sku}`}
                        data={stocks.data}
                        isError={stocks.isError}
                        onRefresh={refresh}
                        list={list}
                        noResultHint="검색어를 바꾸거나 창고 · 상태 필터를 해제해 보세요."
                        onRowClick={select}
                        // 패널이 부품 단위라 같은 부품의 다른 창고 줄도 함께 표시
                        isRowSelected={(row) => row.sku === selectedSku}
                    />
                </div>
                {/* key: 다른 부품을 고르면 패널 상태(수정 중인 줄)를 처음부터 — useEffect로 지우면 한 번 더 그리는 사이 이전 부품의 수정 줄이 보임 */}
                {selectedSku && (
                    <InventoryDetailPanel
                        key={selectedSku}
                        data={detail.data}
                        error={detail.error}
                        onRetry={() => void detail.refetch()}
                        onAdjust={canAdjust ? openAdjust : undefined}
                    />
                )}
            </div>
            {canAdjust && (
                <StockAdjustModal
                    key={adjusting.key}
                    open={adjusting.open}
                    initialItem={adjusting.item}
                    onClose={() => setAdjusting((prev) => ({ ...prev, open: false }))}
                    outcomes={outcomes}
                    onOutcomeChange={changeOutcome}
                />
            )}
        </div>
    )
}

// 7열(화면 명세 IV-01 — 상세 패널 자리 때문에 안전재고 대비 · 보관 위치는 뺌). 머리줄 이름은 Figma.
// 너비는 부품명만 비워 남은 폭을 갖게 하고 나머지는 고정 — 검색 · 필터로 행이 바뀌어도 열이 흔들리지 않게.
// 값은 상세 패널 옆 740px(Figma 353:3293)에서 가장 긴 시드 값이 들어가는 폭(12/7 브라우저 측정, 칸 여백 포함):
// SKU 'GEAR-OIL-75W90-1L' 133 · 창고 '서울 영등포지점' 89 · 안전재고 '기본 1,000' 63 · 최근 조정 'MM-dd HH:mm' 76 →
// 남은 폭은 부품명(가장 긴 '스태빌라이저 링크 (전륜)' 139). 세로 스크롤바가 생겨도 801행 모두 잘리지 않음
const COLUMNS: readonly Column<StockRow, StockSortField>[] = [
    {
        key: 'name',
        header: '부품명',
        sortField: 'name',
        tone: 'strong',
        render: (row) => (
            <>
                {row.itemName}
                {!row.itemActive && <span className="text-body text-text-hint"> (비활성)</span>}
            </>
        ),
    },
    { key: 'sku', header: 'SKU', sortField: 'sku', tone: 'muted', width: 148, render: (row) => row.sku },
    { key: 'warehouse', header: '창고', sortField: 'warehouse', width: 104, render: (row) => row.warehouseName },
    {
        key: 'currentQuantity',
        header: '현재고',
        sortField: 'currentQuantity',
        align: 'right',
        tone: 'strong',
        width: 64,
        render: (row) => formatNumber(row.currentQuantity),
    },
    {
        key: 'safetyStock',
        header: '안전재고',
        sortField: 'safetyStock',
        align: 'right',
        tone: 'muted',
        width: 76,
        // 부품 기본값을 쓰면 "기본"(화면 명세 IV-01) — 숫자 앞에 둬서 숫자 끝이 열 오른쪽에 맞게
        render: (row) => (
            <>
                {row.safetyStockSource === 'ITEM_DEFAULT' && <span className="mr-1.5 text-caption text-text-hint">기본</span>}
                {formatNumber(row.safetyStock)}
            </>
        ),
    },
    {
        key: 'status',
        header: '상태',
        sortField: 'status',
        width: 52,
        render: (row) => <StatusDot tone={STOCK_STATUS_TONE[row.status]}>{STOCK_STATUS_LABEL[row.status]}</StatusDot>,
    },
    {
        key: 'lastAdjustedAt',
        header: '최근 조정',
        sortField: 'lastAdjustedAt',
        align: 'right',
        tone: 'muted',
        width: 100,
        render: (row) => (row.lastAdjustedAt ? formatMonthDayTime(row.lastAdjustedAt) : '—'),
    },
]
