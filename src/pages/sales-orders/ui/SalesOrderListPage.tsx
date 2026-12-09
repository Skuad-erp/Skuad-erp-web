// SO-01 발주 요청 목록(본사) · SO-04(지점) — 같은 주소, 소속으로 화면을 나눔(설계 2장). 본사(SO-01)는 다음 PR(#50)
import { useAuthStore } from '@/shared/auth'
import { BranchSalesOrderList } from './BranchSalesOrderList'

export function SalesOrderListPage() {
    const user = useAuthStore((s) => s.user)
    if (user?.tenancyType === 'BRANCH') return <BranchSalesOrderList branchCode={user.tenancyCode} />
    return <h1 className="text-title">발주 요청 목록</h1>
}
