// DA-01 대시보드. 네 서비스를 따로 불러 한 서비스가 실패하면 그 숫자와 목록에만 [다시 시도]를 보임
import { useNavigate } from 'react-router'
import { IconRefresh } from '@tabler/icons-react'
import { useActiveItemCount, useInventoryDashboard, useProcurementDashboard, useSalesDashboard } from '@/shared/api'
import { recentAdjustmentsUrl } from '@/shared/lib'
import { Button, KpiTile } from '@/shared/ui'
import { confirmedPurchaseOrdersUrl, salesOrdersUrl } from '../model/dashboard'
import { DelayedOrdersCard } from './DelayedOrdersCard'
import { TodoCard } from './TodoCard'

export function DashboardPage() {
    const navigate = useNavigate()
    const items = useActiveItemCount()
    const inventory = useInventoryDashboard()
    const procurement = useProcurementDashboard()
    const sales = useSalesDashboard()

    // 새로고침은 대시보드 조회 넷만. 이름 조회는 실패해도 코드가 보여 넣지 않음
    const refresh = () => {
        void items.refetch()
        void inventory.refetch()
        void procurement.refetch()
        void sales.refetch()
    }
    const stock = inventory.data
    const po = procurement.data
    const so = sales.data

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <div className="flex h-10 items-center">
                <h1 className="text-title text-text">대시보드</h1>
                <Button variant="secondary" onClick={refresh} className="ml-auto gap-1.5">
                    <IconRefresh size={16} aria-hidden />
                    새로고침
                </Button>
            </div>

            {/* 누르는 상자는 옮겨 간 목록에서 같은 숫자가 보이는 조건으로 감. 그 목록의 같은 상자가 눌려 보임
                숫자 색도 옮겨 간 목록의 그 상자와 같게(1건 이상일 때, 12/21). 옮겨 갈 상자가 없는 최근 7일 조정과 보기 전용은 검정 */}
            <div role="group" aria-label="재고 지표" className="grid grid-cols-4 gap-4">
                <KpiTile
                    label="총 부품"
                    value={items.data?.count}
                    isError={items.isError}
                    onRetry={() => void items.refetch()}
                    onClick={() => navigate('/items')}
                    valueTone={items.data && items.data.count > 0 ? 'success' : undefined} // IM-01 활성 부품
                />
                <KpiTile
                    label="안전재고 미만"
                    value={stock?.shortageCount}
                    isError={inventory.isError}
                    onRetry={() => void inventory.refetch()}
                    onClick={() => navigate('/inventory?status=SHORTAGE')}
                    valueTone={stock && stock.shortageCount > 0 ? 'warning' : undefined}
                />
                <KpiTile
                    label="재고 없음"
                    value={stock?.outOfStockCount}
                    isError={inventory.isError}
                    onRetry={() => void inventory.refetch()}
                    onClick={() => navigate('/inventory?status=OUT')}
                    valueTone={stock && stock.outOfStockCount > 0 ? 'danger' : undefined}
                />
                <KpiTile
                    label="최근 7일 조정"
                    value={stock?.recentAdjustmentCount}
                    isError={inventory.isError}
                    onRetry={() => void inventory.refetch()}
                    onClick={() => navigate(recentAdjustmentsUrl())}
                />
            </div>

            <div role="group" aria-label="주문 지표" className="grid grid-cols-4 gap-4">
                <KpiTile
                    label="구매 입고 대기"
                    value={po?.confirmedCount}
                    isError={procurement.isError}
                    onRetry={() => void procurement.refetch()}
                    onClick={() => navigate(confirmedPurchaseOrdersUrl())}
                    valueTone={po && po.confirmedCount > 0 ? 'primary-vivid' : undefined} // PO-01 도착 예정
                />
                {/* 보기 전용: 구매 주문 목록에 도착 예정일 필터가 없어 이 숫자만 골라 보일 수 없음 */}
                <KpiTile
                    label="구매 7일 내 도착 예정"
                    value={po?.dueWithin7DaysCount}
                    isError={procurement.isError}
                    onRetry={() => void procurement.refetch()}
                />
                <KpiTile
                    label="발주 승인 대기"
                    value={so?.requestedCount}
                    isError={sales.isError}
                    onRetry={() => void sales.refetch()}
                    onClick={() => navigate(salesOrdersUrl('REQUESTED'))}
                    valueTone={so && so.requestedCount > 0 ? 'warning' : undefined} // SO-01 승인 대기
                />
                <KpiTile
                    label="발주 출고 대기"
                    value={so?.approvedCount}
                    isError={sales.isError}
                    onRetry={() => void sales.refetch()}
                    onClick={() => navigate(salesOrdersUrl('APPROVED'))}
                    valueTone={so && so.approvedCount > 0 ? 'warning' : undefined} // SO-01 출고 대기
                />
            </div>

            {/* items-start: 두 카드가 각자 내용 높이 */}
            <div className="grid grid-cols-2 items-start gap-4">
                <TodoCard />
                <DelayedOrdersCard />
            </div>
        </div>
    )
}
