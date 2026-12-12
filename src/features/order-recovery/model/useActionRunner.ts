// 본문 없는 처리 보내기(SO 승인, 취소 / PO 확정, 취소) — 상세 버튼과 목록 행 메뉴가 같이 씀(#62). 도메인은 보낼 요청과 성공 문구만
// 넘기고, 결과 처리(성공 토스트와 잠금, 거절 토스트, 결과 모름이면 결과 확인)는 여기서 한 번만 씀(#79).
// 실패는 오류 코드와 상관없이 서버 문구 토스트 + 재조회(12/2, 재조회는 처리 훅이 걸어 둠). 400 검증 거절은 details의 서버 문구(#93).
// 결과를 모르면 결과 확인(CM-08)
import type { ApiError } from '@/shared/api'
import { useToast, type ToastOptions } from '@/shared/ui'
import { failureOf, refusalMessage, sessionGeneration, type OrderRecovery } from './orderRecovery'

type Options<A extends string> = {
    close: () => void // 확인 모달 닫기 — 성공이면 바뀐 상태가 그려진 뒤, 실패면 바로(열린 동안은 토스트가 dim 아래에 가려짐)
    doneMessage: (action: A, orderNumber: string) => string // 성공 토스트
    // 서버가 받지 않았을 때 화면마다 더 할 일 — 돌려준 동작이 있으면 토스트 오른쪽에(예: 목록의 재고 부족 [상세])
    onRefused?: (error: ApiError, orderNumber: string) => ToastOptions['action']
}

// send: 처리 요청(mutateAsync). 처리 훅이 화면 데이터를 다시 받은 뒤 끝나고, 다시 받기 경계(refreshFrom)를 돌려줌
export function useActionRunner<A extends string>(
    recovery: Pick<OrderRecovery<A>, 'start' | 'succeed'>,
    { close, doneMessage, onRefused }: Options<A>,
) {
    const showToast = useToast()

    // 결과는 mutate에 넘기는 콜백이 아니라 mutateAsync의 약속으로 받음 — 그 콜백은 부른 화면이 내려가면 불리지 않아(TanStack Query),
    // 응답을 기다리는 동안 뒤로 가기로 나가면 결과 확인(CM-08)이 시작되지 않고 잠금도 남지 않음(#62 리뷰). 약속은 화면과 상관없이
    // 끝나고, 내려간 화면의 close는 아무 일도 하지 않음. 토스트는 앱 전체에 뜸(성공과 결과 확인 문구에는 주문 번호가 있음).
    // 그사이 로그아웃했거나 다른 사람이 로그인했으면 결과를 버림(보낸 때의 세대와 비교).
    // 성공 — 처리 훅이 화면 데이터를 다시 받은 뒤에 불림(모달은 그때까지 '처리 중…'), 바뀐 상태가 그려진 채로 닫고 토스트.
    // 다시 받기가 실패했으면 복구 상태가 잠금과 [다시 확인]을 맡음(PR #65 리뷰 1차, 2차)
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
