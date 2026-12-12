// IV-03 재고 이력 — 필터 줄(검색, 창고, 유형, 일시 기간) + 이동 이력 표. 숫자 상자와 상세 화면은 없음(화면 명세 IV-03).
// IV-01 상세 패널의 [전체 이력 보기]가 ?keyword=SKU로 여기에 옴. 임의 부품의 6개월 이력(KPI 3)은 기간을 넓혀 봄
import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconArrowsExchange, IconBuildingWarehouse } from '@tabler/icons-react'
import { movementKeys, useEveryWarehouse, useMovements, type MovementRow, type MovementSortField } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatDateTime, formatSignedNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import { DataTable, MultiSelect, PeriodFilter, SearchInput, type Column, type SelectOption } from '@/shared/ui'
import {
    MOVEMENT_LIST,
    MOVEMENT_PERIOD,
    MOVEMENT_REASON_LABEL,
    MOVEMENT_TYPE_LABEL,
    MOVEMENT_TYPE_OPTIONS,
    MOVEMENT_TYPE_TONE,
    SYSTEM_ACTOR,
    typesOf,
} from '../model/movementList'

export function MovementHistoryPage() {
    const user = useAuthStore((s) => s.user)
    const isBranch = user?.tenancyType === 'BRANCH'
    const list = useListParams(MOVEMENT_LIST)
    const period = periodOf(list.params.startDate, list.params.endDate, MOVEMENT_PERIOD)
    const types = typesOf(list.params.types)
    const { page, size, sort, direction, keyword } = list.params

    // 창고 필터 후보: 비활성까지 모든 창고(FR-MV-03), 비활성은 이름 뒤 "(비활성)"(IV-01 비활성 부품과 같은 표기).
    // 지점은 칸이 자기 지점으로 잠겨 이름을 보이는 데만 씀(창고 목록 WH-API-02는 전원 조회)
    const warehouses = useEveryWarehouse()
    const warehouseOptions = useMemo<SelectOption[]>(
        () => (warehouses.data ?? []).map((w) => ({ value: w.warehouseCode, label: w.active ? w.name : `${w.name} (비활성)` })),
        [warehouses.data],
    )
    // 보낼 창고 조건. 지점은 서버가 자기 지점으로 거르니 보내지 않음(주소에 다른 창고가 있어도 404가 나지 않게, IV-01과 같음).
    // 본사는 후보를 받은 뒤 후보에 없는 코드(손으로 고친 주소)를 뺌: 없는 창고는 서버가 404라 목록 전체가 실패로 보이지 않게
    // (PO-01 공급사 필터와 같은 규칙). 받기 전이나 실패면 주소 값 그대로
    const urlCodes = list.params.warehouseCodes
    const warehouseCodes = useMemo(() => {
        if (isBranch) return undefined
        if (!warehouses.data || !urlCodes) return urlCodes
        const known = urlCodes.filter((code) => warehouses.data.some((w) => w.warehouseCode === code))
        return known.length > 0 ? known : undefined
    }, [isBranch, warehouses.data, urlCodes])

    // 기간은 칸에 보이는 날짜를 늘 보냄(다른 목록은 기본 기간이면 빼고 서버 기본에 맡김). 이 서버의 기본 기간 계산을 아직 몰라서
    // (shared/api movements.ts 가정), 빼면 칸에 보이는 기간과 서버가 거른 기간이 하루 어긋날 수 있음. 주소는 그대로 기본이면 비움
    const movements = useMovements({ page, size, sort, direction, keyword, warehouseCodes, types, startDate: period.from, endDate: period.to })
    useLastPageFallback(list, movements)

    // [새로고침], [다시 시도]: 이동 이력. 창고 후보는 실패해 있을 때만 같이 다시 받음(받은 후보는 그대로 씀).
    // 후보가 실패한 채면 창고 칸이 잠기고 주소의 모르는 코드를 거르지 못해, 이력 조회가 404로 계속 실패할 수 있어서.
    // 후보를 받으면 모르는 코드가 빠져 조건이 바뀌므로 이력도 그 조건으로 다시 받음
    const queryClient = useQueryClient()
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: movementKeys.all })
        if (warehouses.isError) void warehouses.refetch()
    }

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤(DataTable 주석, 바깥은 flex h-screen flex-col)
        <div className="flex h-screen flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">재고 이력</h1>
            </div>

            <div className="flex shrink-0 items-center gap-4 rounded-lg border border-divider bg-white px-4 py-3">
                {/* key: CM-03 [필터 초기화]를 누르면 아직 적용 전인 입력 글자도 비움(useListParams resetVersion) */}
                <SearchInput
                    key={list.resetVersion}
                    label="부품 검색"
                    placeholder="부품명 또는 SKU 검색"
                    maxLength={50}
                    value={keyword ?? ''}
                    onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    className="flex-1"
                />
                <MultiSelect
                    label="창고"
                    icon={IconBuildingWarehouse}
                    values={isBranch && user ? [user.tenancyCode] : (warehouseCodes ?? [])}
                    options={warehouseOptions}
                    onChange={(codes) => list.setFilter('warehouseCodes', codes)}
                    disabled={isBranch}
                    className="w-50"
                />
                <MultiSelect
                    label="유형"
                    icon={IconArrowsExchange}
                    values={types ?? []}
                    options={MOVEMENT_TYPE_OPTIONS}
                    onChange={(values) => list.setFilter('types', values)}
                    className="w-44"
                />
                <PeriodFilter label="일시" rule={MOVEMENT_PERIOD} period={period} onChange={list.setFilters} />
            </div>

            <DataTable
                label="재고 이력 목록"
                columns={COLUMNS}
                rowKey={(row) => String(row.movementId)}
                data={movements.data}
                isError={movements.isError}
                onRefresh={refresh}
                list={list}
                // 기본 조건이 최근 30일이라 0건이어도 이전 이력은 있을 수 있음(PO-01과 같은 이유, 문구는 명세에 없어 정함)
                emptyHint="최근 30일 동안 재고 이동이 없습니다. 이전 이력은 기간을 넓혀 찾을 수 있습니다."
                noResultHint="검색어를 바꾸거나 창고, 유형, 기간 필터를 해제해 보세요."
            />
        </div>
    )
}

// 8열: 일시, SKU, 부품명, 창고, 유형, 수량, 사유와 출처, 담당자(화면 명세 IV-03, FR-MV-03 응답 항목).
// 정렬은 SKU와 사유를 뺀 6열(화면 명세 정렬 항목). 너비는 부품명만 비워 남은 폭을 갖게 함(DataTable table-fixed, SKU는 IV-01과 같게)
const COLUMNS: readonly Column<MovementRow, MovementSortField>[] = [
    {
        key: 'occurredAt',
        header: '일시',
        sortField: 'occurredAt',
        tone: 'muted',
        className: 'w-36',
        render: (row) => formatDateTime(row.occurredAt),
    },
    { key: 'sku', header: 'SKU', tone: 'muted', className: 'w-37', render: (row) => row.sku },
    { key: 'name', header: '부품명', sortField: 'name', tone: 'strong', render: (row) => row.itemName },
    { key: 'warehouse', header: '창고', sortField: 'warehouse', className: 'w-32', render: (row) => row.warehouseName },
    {
        key: 'type',
        header: '유형',
        sortField: 'type',
        className: 'w-20',
        render: (row) => <span className={MOVEMENT_TYPE_TONE[row.type]}>{MOVEMENT_TYPE_LABEL[row.type]}</span>,
    },
    {
        key: 'quantity',
        header: '수량',
        sortField: 'quantity',
        align: 'right',
        className: 'w-20',
        render: (row) => <span className={MOVEMENT_TYPE_TONE[row.type]}>{formatSignedNumber(row.quantity)}</span>,
    },
    // 사유 뒤에 출처 번호(PO, SO, ADJ). 링크는 걸지 않음: 화면 명세가 '표시'까지이고, 원천 상세는 권한이 따로라서
    // (FR-MV-03 'ADJ 상세는 관리 권한만', 발주와 구매 주문은 그 주문의 권한). 초기 재고는 번호가 없음
    { key: 'reason', header: '사유와 출처', className: 'w-52 pl-6', render: (row) => <ReasonCell row={row} /> },
    { key: 'actor', header: '담당자', sortField: 'actor', className: 'w-32', render: (row) => <ActorCell row={row} /> },
]

// 모르는 사유 코드(현장 사용처럼 서버에 새로 생긴 값)는 코드 그대로 — 빈칸으로 보이지 않게
function ReasonCell({ row }: { row: MovementRow }) {
    return (
        <span className="block truncate">
            {MOVEMENT_REASON_LABEL[row.reason] ?? row.reason}
            {row.sourceNo && <span className="ml-1.5 text-caption text-text-secondary">{row.sourceNo}</span>}
        </span>
    )
}

// 이름 뒤에 사번(보조색). 초기 재고는 '시스템'만
function ActorCell({ row }: { row: MovementRow }) {
    return (
        <span className="block truncate">
            {row.actorName}
            {row.actorEmployeeNo !== SYSTEM_ACTOR && <span className="ml-1.5 text-caption text-text-secondary">{row.actorEmployeeNo}</span>}
        </span>
    )
}
