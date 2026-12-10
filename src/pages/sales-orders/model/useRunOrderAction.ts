// 승인과 취소 보내기 — 상세(SO-02) 버튼과 목록 행 메뉴(SO-01, SO-04)가 같이 씀(#62). 거절은 사유 양식이 있어 RejectModal이 보냄.
// 실패는 오류 코드와 상관없이 서버 문구 토스트 + 재조회(12/2, 재조회는 처리 훅이 걸어 둠). 결과를 모르면 결과 확인(CM-08)
import { ApiError, useApproveSalesOrder, useCancelSalesOrder } from '@/shared/api'
import { useToast, type ToastOptions } from '@/shared/ui'
import { isOutcomeUnknown, sessionGeneration, type OrderRecovery } from './orderRecovery'
import { actionDoneMessage } from './salesOrderActions'

// 처리 요청 실패 나누기 — 거절 모달도 씀(400 칸 오류를 먼저 본 뒤)
// - unknown: 응답 없음, 503 — 서버가 받았는지 모름(CM-08)
// - silent: 정지, 비밀번호 변경 필요(http 인터셉터가 로그인 화면이나 강제 변경 화면으로 옮김), ApiError가 아닌 코드 버그(콘솔에만)
// - refused: 서버가 받지 않았다는 답(이미 처리됨, 권한 없음, 재고 부족 등) — 서버 문구 토스트
export function failureOf(error: unknown): 'unknown' | 'silent' | 'refused' {
    if (isOutcomeUnknown(error)) return 'unknown'
    if (!(error instanceof ApiError)) return 'silent'
    if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return 'silent'
    return 'refused'
}

type Options = {
    close: () => void // 확인 모달 닫기 — 성공이면 바뀐 상태가 그려진 뒤, 실패면 바로(열린 동안은 토스트가 dim 아래에 가려짐)
    // 서버가 받지 않았을 때 화면마다 더 할 일 — 돌려준 동작이 있으면 토스트 오른쪽에(예: 목록의 재고 부족 [상세])
    onRefused?: (error: ApiError, soNumber: string) => ToastOptions['action']
}

export function useRunOrderAction(recovery: Pick<OrderRecovery, 'start' | 'succeed'>, { close, onRefused }: Options) {
    const approve = useApproveSalesOrder()
    const cancel = useCancelSalesOrder()
    const showToast = useToast()

    // 결과는 mutate에 넘기는 콜백이 아니라 mutateAsync의 약속으로 받음 — 그 콜백은 부른 화면이 내려가면 불리지 않아(TanStack Query),
    // 응답을 기다리는 동안 뒤로 가기로 나가면 결과 확인(CM-08)이 시작되지 않고 잠금도 남지 않음(#62 리뷰). 약속은 화면과 상관없이
    // 끝나고, 내려간 화면의 close는 아무 일도 하지 않음. 토스트는 앱 전체에 뜸(성공과 결과 확인 문구에는 요청번호가 있음).
    // 그사이 로그아웃했거나 다른 사람이 로그인했으면 결과를 버림(보낸 때의 세대와 비교).
    // 성공 — 처리 훅이 화면 데이터를 다시 받은 뒤에 불림(모달은 그때까지 '처리 중…'), 바뀐 상태가 그려진 채로 닫고 토스트.
    // 다시 받기가 실패했으면 복구 상태가 잠금과 [다시 확인]을 맡음(PR #65 리뷰 1차, 2차)
    const run = (action: 'approve' | 'cancel', soNumber: string) => {
        const mutation = action === 'approve' ? approve : cancel
        const session = sessionGeneration()
        void mutation.mutateAsync(soNumber).then(
            ({ refreshFrom }) => {
                if (sessionGeneration() !== session) return
                close()
                showToast({ message: actionDoneMessage(action, soNumber) })
                recovery.succeed(soNumber, action, refreshFrom)
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                close()
                const failure = failureOf(error)
                if (failure === 'unknown') recovery.start(soNumber, action)
                if (failure !== 'refused') return
                const refused = error as ApiError
                showToast({ message: refused.message, action: onRefused?.(refused, soNumber) })
            },
        )
    }

    return { run, pending: { approve: approve.isPending, cancel: cancel.isPending } }
}
