// IV-03 재고 이력. 재고 상세 패널의 [전체 이력 보기]가 ?keyword=SKU로 여기에 옴
import { useMemo } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { IconArrowsExchange, IconBuildingWarehouse } from '@tabler/icons-react'
import { movementKeys, useEveryWarehouse, useMovements, type MovementRow, type MovementSortField } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { formatDateTime, formatSignedNumber, periodOf, useLastPageFallback, useListParams } from '@/shared/lib'
import { DataTable, MultiSelect, PeriodFilter, ResetButton, SearchInput, type Column, type SelectOption } from '@/shared/ui'
import {
    MOVEMENT_LIST,
    MOVEMENT_PERIOD,
    MOVEMENT_PERIOD_PRESETS,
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

    // 창고 필터 후보는 비활성까지 모든 창고. 지점은 칸이 자기 지점으로 잠겨 이름을 보이는 데만 씀
    const warehouses = useEveryWarehouse()
    const warehouseOptions = useMemo<SelectOption[]>(
        () => (warehouses.data ?? []).map((w) => ({ value: w.code, label: w.active ? w.name : `${w.name} (비활성)` })),
        [warehouses.data],
    )
    // 지점은 서버가 자기 지점으로 거르니 창고를 안 보냄(주소에 다른 창고가 있어도 404가 안 나게)
    // 본사는 후보에 없는 코드를 뺌: 없는 창고는 404라 목록 전체가 실패로 보이지 않게
    const urlCodes = list.params.warehouseCodes
    const warehouseCodes = useMemo(() => {
        if (isBranch) return undefined
        if (!warehouses.data || !urlCodes) return urlCodes
        const known = urlCodes.filter((code) => warehouses.data.some((w) => w.code === code))
        return known.length > 0 ? known : undefined
    }, [isBranch, warehouses.data, urlCodes])

    // 기간은 칸에 보이는 날짜를 늘 보냄. 빼면 서버 기본 기간과 하루 어긋날 수 있음
    const movements = useMovements({ page, size, sort, direction, keyword, warehouseCodes, types, startDate: period.from, endDate: period.to })
    useLastPageFallback(list, movements)

    // 창고 후보도 실패해 있으면 같이 다시 받음: 후보가 없으면 모르는 코드를 못 걸러 이력이 404로 계속 실패할 수 있음
    const queryClient = useQueryClient()
    const refresh = () => {
        void queryClient.invalidateQueries({ queryKey: movementKeys.all })
        if (warehouses.isError) void warehouses.refetch()
    }

    return (
        // 화면 높이에 맞춰 표 본문만 스크롤
        <div className="flex h-app flex-col gap-4 px-8 pt-7 pb-4">
            <div className="flex h-10 shrink-0 items-center">
                <h1 className="text-title text-text">재고 이력</h1>
            </div>

            {/* 필터가 많아 두 줄(12/21, 빠른 기간 버튼을 더하니 1440에서 한 줄에 안 들어감). 위: 검색, 창고, 유형 / 아래: 기간, 초기화 */}
            <div className="flex shrink-0 flex-col gap-3 rounded-lg border border-divider bg-white px-4 py-3">
                <div className="flex items-center gap-3">
                    {/* key: 필터 초기화 때 적용 전 입력 글자도 비움 */}
                    <SearchInput
                        key={list.resetVersion}
                        label="부품 검색"
                        placeholder="부품명 · SKU 검색"
                        maxLength={50}
                        value={keyword ?? ''}
                        onSearch={(value, options) => list.setFilter('keyword', value, options)}
                    />
                    <MultiSelect
                        label="창고"
                        icon={IconBuildingWarehouse}
                        values={isBranch && user ? [user.tenancyCode] : (warehouseCodes ?? [])}
                        options={warehouseOptions}
                        onChange={(codes) => list.setFilter('warehouseCodes', codes)}
                        selectAll // 창고가 많아 '전체'에서 몇 곳만 빼기 쉽게(12/20)
                        searchable // 창고가 80곳이 넘어 이름으로 찾게(12/20)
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
                </div>
                <div className="flex items-center gap-3">
                    <PeriodFilter
                        label="일시"
                        rule={MOVEMENT_PERIOD}
                        period={period}
                        onChange={list.setFilters}
                        presets={MOVEMENT_PERIOD_PRESETS}
                    />
                    {/* 초기화: 검색, 필터를 모두 풀고 정렬은 둠. 기간은 기본 기간으로 */}
                    <ResetButton onClick={() => list.resetFilters()} />
                </div>
            </div>

            <DataTable
                label="재고 이력 목록"
                columns={COLUMNS}
                rowKey={(row) => String(row.movementId)}
                data={movements.data}
                isError={movements.isError}
                onRefresh={refresh}
                list={list}
                // 기본 조건이 최근 30일이라 0건이어도 이전 이력은 있을 수 있음
                emptyHint="최근 30일 기준"
            />
        </div>
    )
}

// 정렬은 SKU와 사유를 뺀 6열. 부품명만 너비를 비워 남은 폭을 갖게 함
const COLUMNS: readonly Column<MovementRow, MovementSortField>[] = [
    {
        key: 'occurredAt',
        header: '일시',
        sortField: 'occurredAt',
        tone: 'muted',
        width: 144,
        render: (row) => formatDateTime(row.occurredAt),
    },
    { key: 'sku', header: 'SKU', tone: 'muted', width: 148, render: (row) => row.sku },
    { key: 'name', header: '부품명', sortField: 'name', tone: 'strong', render: (row) => row.itemName },
    { key: 'warehouse', header: '창고', sortField: 'warehouse', width: 128, render: (row) => row.warehouseName },
    {
        key: 'type',
        header: '유형',
        sortField: 'type',
        width: 80,
        render: (row) => <span className={MOVEMENT_TYPE_TONE[row.type]}>{MOVEMENT_TYPE_LABEL[row.type]}</span>,
    },
    {
        key: 'quantity',
        header: '수량',
        sortField: 'quantity',
        width: 80,
        render: (row) => <span className={MOVEMENT_TYPE_TONE[row.type]}>{formatSignedNumber(row.quantity)}</span>,
    },
    // 출처 번호(PO-, SO-, ADJ-, USE-)는 안 보임(12/20 웹 결정). 모르는 사유 코드는 빈칸으로 보이지 않게 코드 그대로
    { key: 'reason', header: '사유', width: 80, render: (row) => MOVEMENT_REASON_LABEL[row.reason] ?? row.reason },
    { key: 'actor', header: '담당자', sortField: 'actor', width: 128, render: (row) => <ActorCell row={row} /> },
]

// 이름 뒤에 사번. 초기 재고는 '시스템'만
function ActorCell({ row }: { row: MovementRow }) {
    return (
        <span className="block truncate">
            {row.actorName}
            {row.actorEmployeeNo !== SYSTEM_ACTOR && <span className="ml-1.5 text-caption text-text-secondary">{row.actorEmployeeNo}</span>}
        </span>
    )
}
