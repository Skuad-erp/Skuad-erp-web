// 상세의 승인과 취소 보내기(거절은 RejectModal이 보냄)
import { useActionRunner } from '@/features/order-recovery'
import { useApproveSalesOrder, useCancelSalesOrder, type ApiError } from '@/shared/api'
import type { SalesOrderRecovery } from './orderRecovery'
import { actionDoneMessage } from './salesOrderActions'

type Options = {
    close: () => void // 확인 모달 닫기
    onRefused?: (error: ApiError) => void // 서버가 거절했을 때 화면이 더 할 일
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
