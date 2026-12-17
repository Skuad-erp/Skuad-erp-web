// DA-01 도착 지연 카드: 구매(예정일 지난 확정 PO)와 판매(희망일 지난 출고됨 SO)의 지연 줄을 합친 표(요구사항 723행).
// 두 조회는 숫자 상자와 같은 키라 요청은 한 번씩만 감. 한쪽만 실패하면 받은 쪽 줄 + 표 위 실패 안내(설계 da-01 3장, 7장 B1)
import { Link } from 'react-router'
import { useProcurementDashboard, useSalesDashboard } from '@/shared/api'
import { Card } from '@/shared/ui'
import { mergeDelayedOrders, useBranchName, useWarehouseName, type DelayedRow } from '../model/dashboard'
import { DashboardTable, type DashboardColumn } from './DashboardTable'

export function DelayedOrdersCard() {
    const procurement = useProcurementDashboard()
    const sales = useSalesDashboard()
    const warehouseName = useWarehouseName()
    const branchName = useBranchName()

    // 데이터 → 오류 → 로딩. 실패는 '데이터 없이 실패'만(다시 받기가 실패하면 보던 줄을 둠, KpiTile과 같은 기준)
    const purchaseFailed = !procurement.data && procurement.isError
    const salesFailed = !sales.data && sales.isError
    // 한쪽이라도 처음 받는 중이면 회색 줄 — 먼저 온 쪽만 보였다가 나중 줄이 사이에 끼어드는 깜빡임을 피함
    const loading = (!procurement.data && !procurement.isError) || (!sales.data && !sales.isError)
    const rows = loading ? undefined : mergeDelayedOrders(procurement.data?.delayedOrders ?? [], sales.data?.delayedOrders ?? [])
    const bothFailed = purchaseFailed && salesFailed
    // 한쪽만 실패: 받은 쪽 줄을 보이되, 그쪽이 0건이어도 '늦은 주문이 없다'고 하지 않음(실패한 쪽에 있을 수 있어서)
    const oneFailed = !loading && purchaseFailed !== salesFailed

    // 열 너비: 카드 하나가 1440 화면에서 약 570px라 고정 열을 줄여 품목에 120px쯤 남김(넘치면 품목만 말줄임).
    // 끝 칸(지연)은 바깥 여백 16px이 더 들어 세 자리 일수도 들어가게
    const columns: DashboardColumn<DelayedRow>[] = [
        { key: 'type', header: '구분', tone: 'muted', width: 48, render: (row) => row.orderType },
        {
            key: 'number',
            header: '주문번호',
            tone: 'strong',
            width: 120,
            render: (row) => (
                <Link to={row.to} className="hover:underline">
                    {row.orderNumber}
                </Link>
            ),
        },
        // PO는 납품 창고, SO는 요청 지점(수령 창고). 이름은 서로 다른 목록에서 찾음(model useWarehouseName, useBranchName)
        {
            key: 'warehouse',
            header: '창고',
            width: 112,
            render: (row) => (row.orderType === 'PO' ? warehouseName(row.warehouseCode) : branchName(row.warehouseCode)),
        },
        // PO는 도착 예정일, SO는 도착 희망일
        { key: 'due', header: '예정일', tone: 'muted', width: 96, render: (row) => row.dueDate },
        { key: 'items', header: '품목', render: (row) => row.itemSummary },
        {
            key: 'delay',
            header: '지연',
            align: 'right',
            width: 72,
            render: (row) => <span className="text-danger">{row.delayDays}일</span>,
        },
    ]

    return (
        // 건수 칩은 두 쪽을 다 받았을 때만(일부만 센 숫자를 보이지 않음)
        <Card title="도착 지연" badge={rows && !purchaseFailed && !salesFailed ? `${rows.length}건` : undefined}>
            {oneFailed && (
                <div className="flex items-center justify-between gap-4 border-b border-divider bg-surface-subtle px-6 py-2.5">
                    <p className="text-caption text-danger">{purchaseFailed ? '구매 주문' : '발주 요청'} 지연을 불러오지 못했습니다.</p>
                    <button
                        type="button"
                        onClick={() => void (purchaseFailed ? procurement.refetch() : sales.refetch())}
                        className="cursor-pointer text-caption text-danger"
                    >
                        다시 시도
                    </button>
                </div>
            )}
            {!(oneFailed && rows?.length === 0) && (
                <DashboardTable
                    label="도착 지연 주문"
                    columns={columns}
                    rows={rows}
                    rowKey={(row) => `${row.orderType}-${row.orderNumber}`}
                    empty="도착이 늦은 주문이 없습니다"
                    error={
                        bothFailed
                            ? {
                                  title: '도착 지연을 불러오지 못했습니다',
                                  onRetry: () => {
                                      void procurement.refetch()
                                      void sales.refetch()
                                  },
                              }
                            : undefined
                    }
                />
            )}
        </Card>
    )
}
