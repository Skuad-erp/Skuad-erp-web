// 구매 주문 상세 화면(PO-03, PO-02 수정 모드)의 머리, 찾을 수 없음, 조회 실패: 공통 틀(shared/ui)에 구매 주문 목록,
// 상태 이름과 색, 문구를 채움(발주 요청 detailParts와 같은 방식, #79)
import type { ReactNode } from 'react'
import type { PurchaseOrderStatus } from '@/shared/api'
import { DetailHeader, DetailLoadFailed, DetailNotFound } from '@/shared/ui'
import { PURCHASE_ORDER_STATUS_LABEL, PURCHASE_ORDER_STATUS_TONE } from '../model/purchaseOrderList'

const PURCHASE_ORDER_LIST = { label: '구매 주문', to: '/purchase-orders' }

type PurchaseOrderHeaderProps = {
    poNumber: string // 주소에서: 불러오는 중이나 오류에도 어느 주문인지 보이게
    status?: PurchaseOrderStatus
    page?: string // 상세 아래 화면 이름(PO-02 수정 모드 '주문 수정')
    backTo: string // 이 탭에 앱이 쌓은 이전 기록이 없을 때 뒤로가 갈 곳
    children?: ReactNode // 오른쪽 버튼
}

export function PurchaseOrderHeader({ poNumber, status, page, backTo, children }: PurchaseOrderHeaderProps) {
    return (
        <DetailHeader
            list={PURCHASE_ORDER_LIST}
            number={poNumber}
            status={status && { label: PURCHASE_ORDER_STATUS_LABEL[status], tone: PURCHASE_ORDER_STATUS_TONE[status] }}
            page={page}
            backTo={backTo}
        >
            {children}
        </DetailHeader>
    )
}

// 없는 번호: 문구는 명세에 없어 발주 요청과 같은 꼴로 웹이 정함
export function PurchaseOrderNotFound() {
    return (
        <DetailNotFound
            title="구매 주문을 찾을 수 없습니다"
            description="주문번호를 다시 확인해 주세요."
            list={{ label: '구매 목록', to: '/purchase-orders' }}
        />
    )
}

export function PurchaseOrderLoadFailed({ onRetry }: { onRetry: () => void }) {
    return <DetailLoadFailed title="구매 주문을 불러오지 못했습니다" onRetry={onRetry} />
}
