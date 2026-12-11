// 확인 모달 둘(확정, 취소). 상세(PO-03) 버튼과 목록(PO-01) 행 메뉴가 같은 모달과 문구를 씀(발주 OrderActionDialogs와 같은 꼴).
// 둘 다 늘 그려 두고 열림만 dialog로: 처리 뒤 다시 받은 상태로 버튼(메뉴)이 사라져도 열린 모달이 DOM에서 빠지지 않게
// (빠지면 커서가 연 버튼으로 돌아가지 못함)
// - 확정: 명세는 확인 모달을 취소에만 적었지만, 확정 뒤에는 품목과 수량을 고칠 수 없어(FR-PO-08) 발주 승인과 같은 기준으로 둠(설계 5장 ②)
// - 문구는 명세에 없어 웹이 정함. 말투는 발주 모달과 같게
import { formatNumber } from '@/shared/lib'
import { ConfirmModal } from '@/shared/ui'
import type { DialogAction, PurchaseOrderAction } from '../model/purchaseOrderActions'

// 대상 줄에 쓰는 값: 목록 줄과 상세가 모두 가진 것만
export type DialogOrder = { poNumber: string; vendorName: string; lineCount: number; totalAmount: number }

type PurchaseOrderActionDialogsProps = {
    dialog: PurchaseOrderAction | null // 열린 모달, 없으면 null. 입고는 입고 모달(ReceiveModal)이라 여기서는 둘 다 닫힘
    order: DialogOrder
    pending: Record<DialogAction, boolean>
    onConfirm: (action: DialogAction) => void
    onClose: () => void
}

export function PurchaseOrderActionDialogs({ dialog, order, pending, onConfirm, onClose }: PurchaseOrderActionDialogsProps) {
    // 대상 줄(CM-04 1줄): 'PO-2026-0005 한라엔진부품 3개 품목, 총 ₩1,000,000'
    const target = `${order.poNumber} ${order.vendorName} ${order.lineCount}개 품목, 총 ₩${formatNumber(order.totalAmount)}`
    return (
        <>
            <ConfirmModal
                open={dialog === 'confirm'}
                title="구매 주문 확정"
                target={target}
                result="확정하면 품목과 수량을 고칠 수 없습니다. 입고는 확정한 주문만 처리할 수 있습니다."
                confirmLabel="확정"
                pending={pending.confirm}
                onConfirm={() => onConfirm('confirm')}
                onClose={onClose}
            />
            <ConfirmModal
                open={dialog === 'cancel'}
                title="구매 주문 취소"
                target={target}
                result="취소하면 되돌릴 수 없습니다. 입고 전이라 재고는 바뀌지 않습니다."
                confirmLabel="주문 취소"
                tone="danger"
                pending={pending.cancel}
                onConfirm={() => onConfirm('cancel')}
                onClose={onClose}
            />
        </>
    )
}
