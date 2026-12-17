// DA-01 대시보드(본사 세 역할): 숫자 상자 두 줄(위 재고 4, 아래 주문 4) + 할 일 + 도착 지연(설계 docs/designs/da-01-dashboard.md).
// 네 서비스를 따로 불러 한 서비스가 실패하면 그 숫자와 목록만 "—"와 [다시 시도](F-08). 카드 두 개를 나란히 둔 배치는
// Figma DA-01을 보기 전 가정(설계 8장)
import { useNavigate } from 'react-router'
import { IconRefresh } from '@tabler/icons-react'
import { useActiveItemCount, useInventoryDashboard, useProcurementDashboard, useSalesDashboard } from '@/shared/api'
import { Button, KpiTile } from '@/shared/ui'
import { DelayedOrdersCard } from './DelayedOrdersCard'
import { TodoCard } from './TodoCard'

export function DashboardPage() {
    const navigate = useNavigate()
    const items = useActiveItemCount()
    const inventory = useInventoryDashboard()
    const procurement = useProcurementDashboard()
    const sales = useSalesDashboard()

    // [새로고침]: 대시보드 조회 넷만. 이름 조회(창고, 소속)는 보조라 넣지 않음(실패해도 코드가 보임, 설계 3장)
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

            {/* 위 줄 재고. 누르는 상자 셋은 옮겨 간 목록에서 같은 숫자(화면 명세 DA-01): 총 SKU는 IM-01 활성(IM-01 기본 조건이라
                주소에 상태를 넣지 않음, #116 결정 B1), 부족과 무재고는 IV-01 상태 필터. 강조색은 IV-01 상자와 같게(1건 이상이면 주황, 빨강) */}
            <div role="group" aria-label="재고 지표" className="grid grid-cols-4 gap-4">
                <KpiTile
                    label="총 SKU"
                    value={items.data?.count}
                    isError={items.isError}
                    onRetry={() => void items.refetch()}
                    onClick={() => navigate('/items')}
                />
                <KpiTile
                    label="부족"
                    value={stock?.shortageCount}
                    isError={inventory.isError}
                    onRetry={() => void inventory.refetch()}
                    onClick={() => navigate('/inventory?status=SHORTAGE')}
                    valueTone={stock && stock.shortageCount > 0 ? 'warning' : undefined}
                />
                <KpiTile
                    label="무재고"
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
                />
            </div>

            {/* 아래 줄 주문: 모두 보기 전용(목록은 기간 최대 365일, 대시보드는 기간 제한 없음이라 옮겨 가면 숫자가 다름, 화면 명세) */}
            <div role="group" aria-label="주문 지표" className="grid grid-cols-4 gap-4">
                <KpiTile label="진행 중 PO" value={po?.confirmedCount} isError={procurement.isError} onRetry={() => void procurement.refetch()} />
                <KpiTile
                    label="7일 내 도착 예정 PO"
                    value={po?.dueWithin7DaysCount}
                    isError={procurement.isError}
                    onRetry={() => void procurement.refetch()}
                />
                <KpiTile label="승인 대기 SO" value={so?.requestedCount} isError={sales.isError} onRetry={() => void sales.refetch()} />
                <KpiTile label="출고 대기 SO" value={so?.approvedCount} isError={sales.isError} onRetry={() => void sales.refetch()} />
            </div>

            {/* items-start: 두 카드가 각자 내용 높이(할 일은 7줄까지, 도착 지연은 표 안 스크롤) */}
            <div className="grid grid-cols-2 items-start gap-4">
                <TodoCard />
                <DelayedOrdersCard />
            </div>
        </div>
    )
}
