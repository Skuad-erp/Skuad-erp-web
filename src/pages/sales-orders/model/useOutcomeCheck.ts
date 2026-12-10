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

export function useOutcomeCheck(soNumber: string, refetch: () => Promise<QueryObserverResult<SalesOrderDetail | null>>) {
    const [check, setCheck] = useState<OutcomeCheck | null>(null) // null이면 잠금 없음
    const showToast = useToast()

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
        start: (action: DetailAction) => void run(action),
        retry: () => {
            if (check) void run(check.action)
        },
    }
}
