// 주문별 복구 상태(#62, PR #65 리뷰 4차) — 처리 요청 뒤 화면이 맞는 상태를 아직 모르는 주문을 주문 번호별로 화면 밖에 둠.
// 상세를 나갔다 다시 열거나 목록과 상세를 오가도 같은 주문의 잠금과 띠가 이어지게(화면 명세 CM 공통 '확인 전까지 같은 주문의
// 처리 버튼 비활성'). 컴포넌트 상태에 두면 화면을 새로 만들 때 사라짐(리뷰 3차 Trivial, 4차 Minor 2건).
// - 결과 확인 중(CM-08): 처리 요청이 응답 없이 끝나거나 503 → 상세를 다시 받아 바뀐 상태로 결과를 정함. 확인도 실패하면 '확인 못 함'
// - 처리했지만 못 받음: 처리는 성공했는데 그 뒤 다시 받기가 실패 → 화면이 옛 상태와 옛 버튼이라 잠금(PR #65 리뷰 1차)
// - 재고 부족 대체 줄: 승인 409 뒤 다시 받기도 실패 → 서버가 준 부족 목록으로 띠와 [승인] 잠금(12/9 설계 결정 1)
// 보관: 모듈의 Map + useSyncExternalStore, 사용자가 바뀌면(로그아웃 포함) 비움. 다른 안: Zustand 스토어 하나 더 — 전역 클라이언트
// 상태는 로그인 정보만(12/2 결정) / 쿼리 캐시에 넣기 — 서버 데이터가 아니고, 무효화와 자동 정리(gcTime)에 얽힘
import { useEffect, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryObserverResult } from '@tanstack/react-query'
import { ApiError, salesOrderKeys, useFetchSalesOrder, type SalesOrderDetail } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'
import { ACTION_LABEL, ACTION_TARGET_STATUS, actionDoneMessage, type DetailAction } from './salesOrderActions'
import type { ShortageRow } from './salesOrderDetail'

// 결과를 모르는 실패: 응답 없음(http.ts가 status 0으로 만듦)과 503. 그 밖의 실패는 서버가 받지 않았다는 답이라 토스트 + 재조회
export const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

// 잠금 세 가지. since는 '이 시각까지 받은 화면 데이터는 처리 전 상태'라는 경계 — 화면마다 자기 데이터를 받은 시각(dataUpdatedAt)과
// 견줌(상세는 상세, #62 목록은 목록). 확인 중과 확인 못 함은 데이터와 상관없이 결과 확인만 풂
type OrderLock =
    | { kind: 'checking'; action: DetailAction } // 결과 확인 중
    | { kind: 'unconfirmed'; action: DetailAction } // 결과 확인도 실패 — [다시 확인]
    | { kind: 'stale'; action: DetailAction; since: number } // 처리했지만 못 받음 — since 뒤에 받은 데이터가 오면 풀림

type Shortage = { rows: ShortageRow[]; since: number } // since 뒤에 상세를 받으면 버림(띠는 받은 상세로 그리는 게 먼저)

// 상세 화면의 결과 확인 띠가 쓰는 모양(OutcomeNotice)
export type OutcomeCheck = { action: DetailAction; failed: boolean }

const locks = new Map<string, OrderLock>()
const shortages = new Map<string, Shortage>()
const listeners = new Set<() => void>()
let generation = 0 // 사용자가 바뀔 때마다 올림 — 그 전에 시작한 확인이 늦게 끝나도 새 사용자 화면에 쓰지 않게

function emit() {
    listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

function setLock(soNumber: string, lock: OrderLock | null) {
    if (lock) locks.set(soNumber, lock)
    else locks.delete(soNumber)
    emit()
}

// 로그인 사용자가 없어지거나 다른 사람으로 바뀌면 비움 — 서버 데이터 캐시를 비우는 조건과 같음(app/queryClient.ts)
useAuthStore.subscribe((state, prev) => {
    if (!prev.user || prev.user.employeeNumber === state.user?.employeeNumber) return
    generation += 1
    locks.clear()
    shortages.clear()
    emit()
})

// 결과 확인(CM-08) — 상세를 새로 받아, 바뀐 상태가 처리의 목표 상태면 완료, 아니면 되지 않음(그대로이거나 다른 사람이 먼저 다른 처리를 함).
// 화면 밖에서 돌아 확인 중에 화면을 나가도 끝까지 가고, 결과 토스트는 어느 화면에 있든 띄움(그래서 문구에 요청번호를 넣음)
async function runCheck(
    soNumber: string,
    action: DetailAction,
    fetchOrder: (soNumber: string) => Promise<SalesOrderDetail | null>,
    notify: (message: string) => void,
) {
    if (locks.get(soNumber)?.kind === 'checking') return // 이미 확인 중 — 다시 연 화면이 또 시작하지 않게
    const lock: OrderLock = { kind: 'checking', action }
    const started = generation
    setLock(soNumber, lock)
    // 이 확인이 건 잠금이 그대로일 때만 결과를 씀
    const current = () => started === generation && locks.get(soNumber) === lock
    try {
        const order = await fetchOrder(soNumber)
        if (!current()) return
        setLock(soNumber, null)
        if (!order) return
        notify(
            order.status === ACTION_TARGET_STATUS[action]
                ? actionDoneMessage(action, soNumber)
                : `${soNumber} 발주 요청이 ${ACTION_LABEL[action]}되지 않았습니다. 지금 상태를 확인한 뒤 다시 시도해 주세요.`,
        )
    } catch (error) {
        if (!current()) return
        // 404는 '이 사용자에게 없는 주문'이라는 답이라 확인을 끝냄(상세는 찾을 수 없음으로 바뀜). 그 밖의 실패는 아직 모름
        setLock(soNumber, error instanceof ApiError && error.status === 404 ? null : { kind: 'unconfirmed', action })
    }
}

// 상세 화면(SO-02)용 — 이 주문의 복구 상태를 읽고, 처리 결과에 따라 기록함
export function useOrderRecovery(
    soNumber: string,
    dataUpdatedAt: number, // 상세를 마지막으로 받은 시각 — 실패한 다시 받기로는 바뀌지 않음
    refetch: () => Promise<QueryObserverResult<SalesOrderDetail | null>>,
) {
    const queryClient = useQueryClient()
    const fetchOrder = useFetchSalesOrder()
    const showToast = useToast()
    const lock = useSyncExternalStore(subscribe, () => locks.get(soNumber) ?? null)
    const shortage = useSyncExternalStore(subscribe, () => shortages.get(soNumber) ?? null)
    const notify = (message: string) => showToast({ message })

    // 확인 못 한 채 나갔다 다시 연 화면 — 결과 확인을 다시 시작(띠는 '확인하고 있습니다'로). 확인 중에 다시 열었으면 그 확인이
    // 끝나기를 기다림(runCheck가 두 번 시작하지 않음)
    useEffect(() => {
        const opened = locks.get(soNumber)
        if (opened?.kind === 'unconfirmed') void runCheck(soNumber, opened.action, fetchOrder, (message) => showToast({ message }))
    }, [soNumber, fetchOrder, showToast])

    const check: OutcomeCheck | null = lock && lock.kind !== 'stale' ? { action: lock.action, failed: lock.kind === 'unconfirmed' } : null
    // 처리 성공 뒤에 시작한 조회로 새 상세를 한 번이라도 받으면 풀림. 상태가 목표와 같은지는 보지 않음 — 성공 직후 다른 사람이
    // 상태를 바꿔도(승인 뒤 지점 취소 등) 새 상세를 받는 순간 풀리게
    const stale = lock?.kind === 'stale' && dataUpdatedAt <= lock.since ? lock.action : null
    const shortageRows = shortage && dataUpdatedAt <= shortage.since ? shortage.rows : null

    return {
        check,
        stale, // 처리는 됐지만 새 상태를 못 받은 동작, 없으면 null
        shortageRows, // 승인 409 뒤 다시 받기도 실패했을 때의 부족 줄, 없으면 null
        start: (action: DetailAction) => void runCheck(soNumber, action, fetchOrder, notify),

        // 처리 성공 콜백에서 부름. 처리 훅이 무효화를 기다린 뒤에 불리므로, 이 상세의 마지막 조회는 처리 성공 뒤에 시작한 것
        // (무효화는 진행 중이던 조회를 취소하고 새로 받음, cancelRefetch 기본 true). 그 조회가 성공해 끝났으면 화면은 이미 새 상태.
        // 실패했거나 오프라인이라 멈춰 있으면 잠금. 경계는 지금 시각 — 받은 시각이 그보다 늦은 데이터는 지금 뒤에 끝난 조회이고,
        // 처리 전에 시작해 아직 진행 중인 조회는 위 취소로 없음. 보낸 시각을 경계로 쓰지 않는 이유: 보내기 전에 시작해 보낸 뒤에
        // 끝난 조회는 처리 전 상태를 담고 있어서(PR #65 리뷰 2차)
        succeed: (action: DetailAction) => {
            const state = queryClient.getQueryState<SalesOrderDetail | null>(salesOrderKeys.detail(soNumber))
            if (!state) return
            const refreshed = state.status === 'success' && state.fetchStatus === 'idle'
            // 404는 '이 사용자에게 없는 주문'이라는 답이라 잠그지 않음(화면은 찾을 수 없음으로 바뀜)
            const notFound = state.error instanceof ApiError && state.error.status === 404
            setLock(soNumber, refreshed || notFound ? null : { kind: 'stale', action, since: Date.now() })
        },

        // 승인 직전 재고 부족(409) — 상세를 다시 받음(훅이 건 재조회를 이 refetch가 이어받아 결과를 기다림). 그것도 실패하면
        // 서버가 준 부족 목록을 둠 — 화면을 나갔다 와도 남게(PR #65 리뷰 4차 ①)
        stockConflict: (rows: ShortageRow[]) => {
            const started = generation
            void refetch().then((result) => {
                if (started !== generation || !result.isError || rows.length === 0) return
                shortages.set(soNumber, { rows, since: Date.now() })
                emit()
            })
        },

        // [다시 확인] — 확인 못 함이면 결과 확인을 다시, 처리했지만 못 받음이면 상세만 다시 받음. 처리 요청(POST)은 다시 보내지 않음
        retry: () => {
            if (lock?.kind === 'unconfirmed') void runCheck(soNumber, lock.action, fetchOrder, notify)
            else if (stale) void refetch()
        },
    }
}
