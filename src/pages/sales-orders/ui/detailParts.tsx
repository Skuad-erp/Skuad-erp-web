// 발주 요청 상세 화면(SO-02, SO-03, SO-06)의 머리, 찾을 수 없음, 조회 실패 — 공통 틀(shared/ui)에 발주 요청 목록, 상태 이름과 색,
// 문구를 채움. 카드, 정보 칸, 불러오는 중, 단위 칩은 구매 주문(PO)도 같이 써서 shared/ui로 옮김(#79)
import type { ReactNode } from 'react'
import type { SalesOrderStatus } from '@/shared/api'
import { DetailHeader, DetailLoadFailed, DetailNotFound } from '@/shared/ui'
import { SALES_ORDER_STATUS_LABEL, SALES_ORDER_STATUS_TONE } from '../model/salesOrderList'

const SALES_ORDER_LIST = { label: '발주 요청', to: '/sales-orders' }

type OrderHeaderProps = {
    soNumber: string // 주소에서 — 불러오는 중이나 오류에도 어느 주문인지 보이게
    status?: SalesOrderStatus
    page?: string // 상세 아래 화면 이름(SO-03 '출고 처리', SO-06 '도착 확인')
    backTo: string // 이 탭에 앱이 쌓은 이전 기록이 없을 때 뒤로가 갈 곳
    children?: ReactNode // 오른쪽 버튼
}

export function OrderHeader({ soNumber, status, page, backTo, children }: OrderHeaderProps) {
    return (
        <DetailHeader
            list={SALES_ORDER_LIST}
            number={soNumber}
            status={status && { label: SALES_ORDER_STATUS_LABEL[status], tone: SALES_ORDER_STATUS_TONE[status] }}
            page={page}
            backTo={backTo}
        >
            {children}
        </DetailHeader>
    )
}

// 없는 번호와 다른 지점 주문 — 문구는 웹이 정함(12/9 SO-02 결정 ④)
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
