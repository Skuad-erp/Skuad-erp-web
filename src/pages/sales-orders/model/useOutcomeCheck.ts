// 처리 결과 확인(CM-08) — 이 화면이 보낸 처리 요청이 응답 없이 끝나거나 503이면 성공으로도 실패로도 보지 않음.
// 버튼을 잠그고 상세를 다시 받아, 바뀐 상태로 결과를 정함(설계 6장, 화면 명세 CM 공통 '처리 결과 확인 중').
// 다시 보내도 두 번 반영되지 않게 막는 건 서버(요청됨, 승인됨에서만 받음)이고, 화면은 결과를 모르는 동안만 잠금
import { useState } from 'react'
import type { QueryObserverResult } from '@tanstack/react-query'
import { ApiError, type SalesOrderDetail } from '@/shared/api'
import { useToast } from '@/shared/ui'
import { ACTION_LABEL, ACTION_TARGET_STATUS, actionDoneMessage, type DetailAction } from './salesOrderActions'

// 결과를 모르는 실패: 응답 없음(http.ts가 status 0으로 만듦)과 503. 그 밖의 실패는 서버가 받지 않았다는 답이라 토스트 + 재조회
export const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

export type OutcomeCheck = {
    action: DetailAction
    failed: boolean // 다시 받기도 실패 — 잠금을 두고 [다시 확인]을 보여 줌
}

// 처리는 성공했는데 그 뒤 상세를 다시 받지 못함 — 성공 응답은 받았으니 결과는 알지만, 화면은 옛 상태와 옛 버튼을 그림.
// 상세를 다시 받는 건 훅(useSalesOrderAction)의 무효화인데, invalidateQueries는 다시 받기가 실패해도 오류를 삼켜 처리 성공으로 끝남(PR #65 리뷰 1차)
type Succeeded = { soNumber: string; action: DetailAction; sentAt: number }

export function useOutcomeCheck(
    soNumber: string,
    dataUpdatedAt: number, // 상세를 마지막으로 받은 시각(조회 결과의 dataUpdatedAt) — 실패한 다시 받기로는 바뀌지 않음
    refetch: () => Promise<QueryObserverResult<SalesOrderDetail | null>>,
) {
    const [check, setCheck] = useState<OutcomeCheck | null>(null) // null이면 잠금 없음
    const [succeeded, setSucceeded] = useState<Succeeded | null>(null)
    const showToast = useToast()
    // 처리 요청을 보낸 뒤로 받은 상세가 없으면 잠금. 상태가 목표와 같은지는 보지 않음 — 성공 직후 다른 사람이 상태를 바꿔도
    // (승인 뒤 지점 취소 등) 새 상세를 받는 순간 풀리게. 같은 밀리초는 보내기 전 조회일 수 있어 잠금 쪽으로 봄
    const stale = succeeded !== null && succeeded.soNumber === soNumber && dataUpdatedAt <= succeeded.sentAt ? succeeded.action : null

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
        // 처리 성공 — sentAt은 처리 요청을 보내기 직전 시각(Date.now())
        succeed: (action: DetailAction, sentAt: number) => setSucceeded({ soNumber, action, sentAt }),
        // [다시 확인] — 상세 GET만 다시 보냄. 처리 요청(POST)은 다시 보내지 않음
        retry: () => {
            if (check) void run(check.action)
            else if (stale) void refetch()
        },
    }
}
