// 처리 결과 확인(CM-08) — 이 화면이 보낸 처리 요청이 응답 없이 끝나거나 503이면 성공으로도 실패로도 보지 않음.
// 버튼을 잠그고 상세를 다시 받아, 바뀐 상태로 결과를 정함(설계 6장, 화면 명세 CM 공통 '처리 결과 확인 중').
// 다시 보내도 두 번 반영되지 않게 막는 건 서버(요청됨, 승인됨에서만 받음)이고, 화면은 결과를 모르는 동안만 잠금
import { useState } from 'react'
import { useQueryClient, type QueryObserverResult } from '@tanstack/react-query'
import { ApiError, salesOrderKeys, type SalesOrderDetail } from '@/shared/api'
import { useToast } from '@/shared/ui'
import { ACTION_LABEL, ACTION_TARGET_STATUS, actionDoneMessage, type DetailAction } from './salesOrderActions'

// 결과를 모르는 실패: 응답 없음(http.ts가 status 0으로 만듦)과 503. 그 밖의 실패는 서버가 받지 않았다는 답이라 토스트 + 재조회
export const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

export type OutcomeCheck = {
    action: DetailAction
    failed: boolean // 다시 받기도 실패 — 잠금을 두고 [다시 확인]을 보여 줌
}

// 처리는 성공했는데 그 뒤 상세를 다시 받지 못함 — 성공 응답은 받았으니 결과는 알지만, 화면은 옛 상태와 옛 버튼을 그림.
// 상세를 다시 받는 건 훅(useSalesOrderAction)의 무효화인데, invalidateQueries는 다시 받기가 실패해도 오류를 삼켜 처리 성공으로 끝남(PR #65 리뷰 1차).
// dataAt은 다시 받기가 실패한 그때 화면에 남은 상세를 받은 시각
type Succeeded = { soNumber: string; action: DetailAction; dataAt: number }

export function useOutcomeCheck(
    soNumber: string,
    dataUpdatedAt: number, // 상세를 마지막으로 받은 시각(조회 결과의 dataUpdatedAt) — 실패한 다시 받기로는 바뀌지 않음
    refetch: () => Promise<QueryObserverResult<SalesOrderDetail | null>>,
) {
    const queryClient = useQueryClient()
    const [check, setCheck] = useState<OutcomeCheck | null>(null) // null이면 잠금 없음
    const [succeeded, setSucceeded] = useState<Succeeded | null>(null)
    const showToast = useToast()
    // 그 뒤로 상세를 한 번이라도 새로 받으면 풀림. 그 조회는 모두 처리 성공 뒤에 시작한 것이라(아래 succeed) 새 상태를 담음.
    // 상태가 목표와 같은지는 보지 않음 — 성공 직후 다른 사람이 상태를 바꿔도(승인 뒤 지점 취소 등) 새 상세를 받는 순간 풀리게
    const stale = succeeded !== null && succeeded.soNumber === soNumber && dataUpdatedAt <= succeeded.dataAt ? succeeded.action : null

    // 처리 성공 콜백에서 부름. 처리 훅이 무효화를 기다린 뒤에 불리므로, 이 상세의 마지막 조회는 처리 성공 뒤에 시작한 것
    // (무효화는 진행 중이던 조회를 취소하고 새로 받음, cancelRefetch 기본 true). 그 조회가 성공해 끝났으면 화면은 이미 새 상태.
    // 실패했거나 오프라인이라 멈춰 있으면 잠금. 보낸 시각과 비교하지 않는 이유: 보내기 전에 시작해 보낸 뒤에 끝난 조회(창으로
    // 돌아올 때의 자동 조회 등)는 받은 시각이 보낸 시각보다 늦지만 처리 전 상태를 담고 있어서(PR #65 리뷰 2차)
    const succeed = (action: DetailAction) => {
        const state = queryClient.getQueryState<SalesOrderDetail | null>(salesOrderKeys.detail(soNumber))
        if (!state) return
        const refreshed = state.status === 'success' && state.fetchStatus === 'idle'
        // 404는 '이 사용자에게 없는 주문'이라는 답이라 잠그지 않음(화면은 찾을 수 없음으로 바뀜, run과 같은 기준)
        const notFound = state.error instanceof ApiError && state.error.status === 404
        setSucceeded(refreshed || notFound ? null : { soNumber, action, dataAt: state.dataUpdatedAt })
    }

    const run = async (action: DetailAction) => {
        setCheck({ action, failed: false })
        const result = await refetch()
        // 404는 '이 사용자에게 없는 주문'이라는 답이라 확인을 끝냄(화면은 찾을 수 없음으로 바뀜). 그 밖의 실패는 아직 모름
        if (result.isError && !(result.error instanceof ApiError && result.error.status === 404)) {
            setCheck({ action, failed: true })
            return
        }
        setCheck(null)
        if (!result.data) return
        if (result.data.status === ACTION_TARGET_STATUS[action]) showToast({ message: actionDoneMessage(action, soNumber) })
        else {
            // 그대로이거나 다른 사람이 먼저 다른 처리를 함 — 서버가 받지 않았으니 버튼을 다시 그린 상태로 돌려줌
            showToast({ message: `${ACTION_LABEL[action]}되지 않았습니다. 지금 상태를 확인한 뒤 다시 시도해 주세요.` })
        }
    }

    return {
        check,
        stale, // 처리는 됐지만 새 상태를 못 받은 동작, 없으면 null
        start: (action: DetailAction) => void run(action),
        succeed, // 처리 성공 — 그 뒤 다시 받기를 못 했으면 잠금
        // [다시 확인] — 상세 GET만 다시 보냄. 처리 요청(POST)은 다시 보내지 않음
        retry: () => {
            if (check) void run(check.action)
            else if (stale) void refetch()
        },
    }
}
