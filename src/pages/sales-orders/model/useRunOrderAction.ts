// 승인과 취소 보내기 — 상세(SO-02) 버튼과 목록 행 메뉴(SO-01, SO-04)가 같이 씀(#62). 거절은 사유 양식이 있어 RejectModal이 보냄.
// 결과 처리(성공 토스트와 잠금, 거절 토스트, 결과 모름이면 결과 확인)는 features/order-recovery의 useActionRunner가 맡음(#79)
import { useActionRunner } from '@/features/order-recovery'
import { useApproveSalesOrder, useCancelSalesOrder, type ApiError } from '@/shared/api'
import type { ToastOptions } from '@/shared/ui'
import type { SalesOrderRecovery } from './orderRecovery'
import { actionDoneMessage } from './salesOrderActions'

type Options = {
    close: () => void // 확인 모달 닫기
    // 서버가 받지 않았을 때 화면마다 더 할 일 — 돌려준 동작이 있으면 토스트 오른쪽에(예: 목록의 재고 부족 [상세])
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
