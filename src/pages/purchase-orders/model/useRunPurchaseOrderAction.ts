// 확정과 취소 보내기: 상세 버튼과 목록 행 메뉴가 같이 씀. 입고는 입고일 양식이 있어 ReceiveModal이 보냄
import { useActionRunner } from '@/features/order-recovery'
import { useCancelPurchaseOrder, useConfirmPurchaseOrder } from '@/shared/api'
import type { PurchaseOrderRecovery } from './orderRecovery'
import { actionDoneMessage, type DialogAction } from './purchaseOrderActions'

export function useRunPurchaseOrderAction(recovery: Pick<PurchaseOrderRecovery, 'start' | 'succeed'>, close: () => void) {
    const confirm = useConfirmPurchaseOrder()
    const cancel = useCancelPurchaseOrder()
    const runAction = useActionRunner(recovery, { close, doneMessage: actionDoneMessage })

    const run = (action: DialogAction, poNumber: string) => {
        const mutation = action === 'confirm' ? confirm : cancel
        runAction(action, poNumber, () => mutation.mutateAsync(poNumber))
    }

    return { run, pending: { confirm: confirm.isPending, cancel: cancel.isPending } }
}
