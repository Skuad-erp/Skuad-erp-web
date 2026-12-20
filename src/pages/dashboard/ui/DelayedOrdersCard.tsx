// DA-01 도착 지연 카드: 구매와 판매의 지연 줄을 합친 표. 한쪽만 실패하면 받은 쪽 줄과 실패 안내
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

    // 실패는 데이터 없이 실패한 것만(다시 받기가 실패하면 보던 줄을 둠)
    const purchaseFailed = !procurement.data && procurement.isError
    const salesFailed = !sales.data && sales.isError
    // 한쪽이라도 처음 받는 중이면 회색 줄: 나중 줄이 사이에 끼어드는 깜빡임을 피함
    const loading = (!procurement.data && !procurement.isError) || (!sales.data && !sales.isError)
    const rows = loading ? undefined : mergeDelayedOrders(procurement.data?.delayedOrders ?? [], sales.data?.delayedOrders ?? [])
    const bothFailed = purchaseFailed && salesFailed
    // 한쪽만 실패하면 0건이어도 '늦은 주문이 없다'고 하지 않음(실패한 쪽에 있을 수 있어서)
    const oneFailed = !loading && purchaseFailed !== salesFailed

    // 카드 폭이 좁아 고정 열을 줄여 품목에 폭을 남김(넘치면 품목만 말줄임)
    // 구분(PO, SO) 열은 없음: 주문번호가 PO-, SO-로 시작해 같은 정보
    const columns: DashboardColumn<DelayedRow>[] = [
        {
            key: 'number',
            header: '주문번호',
            tone: 'strong',
            // 첫 열이라 왼쪽 여백이 커서 번호(약 102px)와 여백 22px이 들어가는 폭
            width: 128,
            render: (row) => (
                <Link to={row.to} className="hover:underline">
                    {row.orderNumber}
                </Link>
            ),
        },
        // PO는 납품 창고, SO는 요청 지점. 이름은 서로 다른 목록에서 찾음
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
            // 세 자리 일수(206일 약 37px)와 끝 열 여백 22px
            width: 64,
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
