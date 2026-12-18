// 승인과 취소 보내기. 상세 버튼과 목록 행 메뉴가 같이 씀(거절은 RejectModal이 보냄)
import { useActionRunner } from '@/features/order-recovery'
import { useApproveSalesOrder, useCancelSalesOrder, type ApiError } from '@/shared/api'
import type { ToastOptions } from '@/shared/ui'
import type { SalesOrderRecovery } from './orderRecovery'
import { actionDoneMessage } from './salesOrderActions'

type Options = {
    close: () => void // 확인 모달 닫기
    // 서버가 거절했을 때 토스트에 붙일 동작(예: 목록의 재고 부족 [상세])
    onRefused?: (error: ApiError, soNumber: string) => ToastOptions['action']
}

export function useRunOrderAction(recovery: Pick<SalesOrderRecovery, 'start' | 'succeed'>, { close, onRefused }: Options) {
    const approve = useApproveSalesOrder()
    const cancel = useCancelSalesOrder()
    const runAction = useActionRunner(recovery, { close, onRefused, doneMessage: actionDoneMessage })

    const run = (action: 'approve' | 'cancel', soNumber: string) => {
        const mutation = action === 'approve' ? approve : cancel
        runAction(action, soNumber, () => mutation.mutateAsync(soNumber))
    }

    return { run, pending: { approve: approve.isPending, cancel: cancel.isPending } }
}
