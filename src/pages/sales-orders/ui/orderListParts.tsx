// 발주 목록 SO-01(본사)과 SO-04(지점)가 같이 쓰는 칸. 열 정의는 화면마다 두고 칸 안 모양만 여기서 맞춤
import { Link } from 'react-router'
import type { SalesOrderRow } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { StatusDot } from '@/shared/ui'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE, type OrderSide } from '../model/salesOrderList'

// 요청번호를 누르면 상세로 감(줄 클릭은 안 씀)
export function SoNumberLink({ row }: { row: SalesOrderRow }) {
    return (
        <Link to={`/sales-orders/${row.soNumber}`} className="hover:underline">
            {row.soNumber}
        </Link>
    )
}

// 단위가 하나면 "30 EA", 섞이면 빈 표시
export function TotalQuantityCell({ row }: { row: SalesOrderRow }) {
    if (row.totalQuantity === null) return <span className="text-text-hint">—</span>
    return (
        <>
            {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.totalQuantityUnit}</span>
        </>
    )
}

export function OrderStatusCell({ row, side }: { row: SalesOrderRow; side: OrderSide }) {
    return <StatusDot tone={SALES_ORDER_STATUS_TONE[side][row.status]}>{SALES_ORDER_STATUS_LABEL[row.status]}</StatusDot>
}
