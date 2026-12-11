// 발주 목록 SO-01(본사)과 SO-04(지점)가 같이 쓰는 칸 — 요청번호 링크, 총 수량, 상태. 기간 칸은 구매 목록(PO-01)도 같이 써서
// shared/ui PeriodFilter로 옮김(#79). 열 너비와 순서는 화면마다 달라(Figma 18:1125, 18:309) 열 정의는 각 화면에 두고, 칸 안 모양만 여기서 맞춤
import { Link } from 'react-router'
import type { SalesOrderRow } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { StatusDot } from '@/shared/ui'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE } from '../model/salesOrderList'

// 요청번호 — 상세로 가는 링크(+ 행 메뉴 '상세'). 줄 클릭은 안 씀(IV-01은 줄 클릭 = 패널에서 고르기라 기준이 갈려서, 12/9 설계)
export function SoNumberLink({ row }: { row: SalesOrderRow }) {
    return (
        <Link to={`/sales-orders/${row.soNumber}`} className="hover:underline">
            {row.soNumber}
        </Link>
    )
}

// 총 수량 — 단위가 하나면 "30 EA"(단위 12px 보조색), 섞이면 "—"(공통 규칙 '총 수량 표기')
export function TotalQuantityCell({ row }: { row: SalesOrderRow }) {
    if (row.totalQuantity === null) return <span className="text-text-hint">—</span>
    return (
        <>
            {formatNumber(row.totalQuantity)} <span className="text-label text-text-secondary">{row.totalQuantityUnit}</span>
        </>
    )
}

export function OrderStatusCell({ row }: { row: SalesOrderRow }) {
    return <StatusDot tone={SALES_ORDER_STATUS_TONE[row.status]}>{SALES_ORDER_STATUS_LABEL[row.status]}</StatusDot>
}
