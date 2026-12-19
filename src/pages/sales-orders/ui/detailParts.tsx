// 발주 요청 상세 화면들(SO-02, SO-03, SO-06)의 머리, 찾을 수 없음, 조회 실패
import type { ReactNode } from 'react'
import type { SalesOrderStatus } from '@/shared/api'
import { DetailHeader, DetailLoadFailed, DetailNotFound } from '@/shared/ui'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE, type OrderSide } from '../model/salesOrderList'

const SALES_ORDER_LIST = { label: '발주 요청', to: '/sales-orders' }

type OrderHeaderProps = {
    soNumber: string // 주소에서 받음. 불러오는 중이나 오류에도 어느 주문인지 보이게
    status?: SalesOrderStatus
    side: OrderSide // 상태 색이 본사와 지점에서 다름
    page?: string // 상세 아래 화면 이름(출고 처리, 도착 확인)
    backTo: string // 이 탭에 앱이 쌓은 이전 기록이 없을 때 뒤로가 갈 곳
    children?: ReactNode // 오른쪽 버튼
}

export function OrderHeader({ soNumber, status, side, page, backTo, children }: OrderHeaderProps) {
    return (
        <DetailHeader
            list={SALES_ORDER_LIST}
            number={soNumber}
            status={status && { label: SALES_ORDER_STATUS_LABEL[status], tone: SALES_ORDER_STATUS_TONE[side][status] }}
            page={page}
            backTo={backTo}
        >
            {children}
        </DetailHeader>
    )
}

// 없는 번호와 다른 지점 주문을 똑같이 보여 줌
export function OrderNotFound() {
    return (
        <DetailNotFound
            title="발주 요청을 찾을 수 없습니다"
            description="요청번호를 다시 확인해 주세요."
            list={{ label: '발주 목록', to: '/sales-orders' }}
        />
    )
}

export function OrderLoadFailed({ onRetry }: { onRetry: () => void }) {
    return <DetailLoadFailed title="발주 요청을 불러오지 못했습니다" onRetry={onRetry} />
}
