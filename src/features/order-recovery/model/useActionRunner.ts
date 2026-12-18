// 본문 없는 처리(SO 승인, 취소 / PO 확정, 취소) 보내기. 상세 버튼과 목록 행 메뉴가 같이 씀
// 성공이면 토스트와 잠금, 거절이면 서버 문구 토스트, 결과를 모르면 결과 확인
import type { ApiError } from '@/shared/api'
import { useToast, type ToastOptions } from '@/shared/ui'
import { failureOf, refusalMessage, sessionGeneration, type OrderRecovery } from './orderRecovery'

type Options<A extends string> = {
    close: () => void // 확인 모달 닫기(열려 있으면 토스트가 dim 아래에 가려짐)
    doneMessage: (action: A, orderNumber: string) => string // 성공 토스트
    // 거절 토스트에 붙일 동작(예: 목록의 재고 부족 [상세])
    onRefused?: (error: ApiError, orderNumber: string) => ToastOptions['action']
}

// send: 처리 요청. 화면 데이터를 다시 받은 뒤 끝나고 다시 받기 경계(refreshFrom)를 돌려줌
export function useActionRunner<A extends string>(
    recovery: Pick<OrderRecovery<A>, 'start' | 'succeed'>,
    { close, doneMessage, onRefused }: Options<A>,
) {
    const showToast = useToast()

    // mutate 콜백이 아니라 mutateAsync 약속으로 결과를 받음. 콜백은 화면이 내려가면 안 불려 나가면 결과 확인이 시작되지 않음.
    // 그사이 사용자가 바뀌었으면 결과를 버림
    return (action: A, orderNumber: string, send: () => Promise<{ refreshFrom: number }>) => {
        const session = sessionGeneration()
        void send().then(
            ({ refreshFrom }) => {
                if (sessionGeneration() !== session) return
                close()
                showToast({ message: doneMessage(action, orderNumber) })
                recovery.succeed(orderNumber, action, refreshFrom)
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                close()
                const failure = failureOf(error)
                if (failure === 'unknown') recovery.start(orderNumber, action)
                if (failure !== 'refused') return
                const refused = error as ApiError
                showToast({ message: refusalMessage(refused), action: onRefused?.(refused, orderNumber) })
            },
        )
    }
}
