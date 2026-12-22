// 처리 결과를 모르는 주문의 잠금과 띠를 주문 번호별로 화면 밖에 둠(컴포넌트 상태면 화면을 다시 열 때 사라져서)
// 상세의 버튼 잠금과 목록 위 띠가 같은 값을 봄. 저장소는 SO, PO 따로
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError, isOutcomeUnknown } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'

// 의존 서비스 503. 제출, 승인, 작성, 수정, 확정은 저장 전에 실패해 '반영 안 됨'이 확정이고,
// 출고, 도착, 입고는 진행 정보를 먼저 저장해서 결과 모름
const DEPENDENCY_UNAVAILABLE: readonly string[] = ['SO_DEPENDENCY_UNAVAILABLE', 'PO_DEPENDENCY_UNAVAILABLE']

// 같은 처리가 다른 본문으로 이미 반영됐다는 답(재고를 바꾸는 처리만). 서버는 이 뒤 주문을 스스로 끝내지 않음
export const isAlreadyApplied = (error: unknown) =>
    error instanceof ApiError && error.status === 422 && error.code === 'STOCK_CHANGE_KEY_MISMATCH'

// 처리 요청 실패 나누기. unknown: 서버가 받았는지 모름(응답 없음, 503), silent: 인터셉터가 화면을 옮기거나 코드 버그,
// refused: 서버가 받지 않음(서버 문구 토스트). changesStock이면 의존 서비스 503과 그 밖 5xx도 unknown
// notApplied: 처리 전에 거절한 것이 확실한 503 코드(처리마다 다름)
export function failureOf(
    error: unknown,
    { changesStock = false, notApplied = [] }: { changesStock?: boolean; notApplied?: readonly string[] } = {},
): 'unknown' | 'silent' | 'refused' {
    if (isOutcomeUnknown(error, [...(changesStock ? [] : DEPENDENCY_UNAVAILABLE), ...notApplied])) return 'unknown'
    if (!(error instanceof ApiError)) return 'silent'
    // 재고만 반영되고 주문 저장이 실패했을 수 있음. 같은 본문으로 다시 보내면 서버가 주문을 끝냄
    if (changesStock && error.status >= 500 && error.status !== 503) return 'unknown'
    if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return 'silent'
    return 'refused'
}

// 본문 없는 처리(확정, 승인, 취소)의 거절 문구. 400 VALIDATION_ERROR는 message가 늘 같고 이유는 details에만 있어
// details의 첫 서버 문구를 씀. 줄 오류는 앞에 'N번째 줄: '
export function refusalMessage(error: ApiError): string {
    const details = error.details
    if (error.code !== 'VALIDATION_ERROR' || typeof details !== 'object' || details === null || Array.isArray(details)) return error.message
    const first = Object.entries(details).find(([, message]) => typeof message === 'string' && message !== '')
    if (!first) return error.message
    const [field, message] = first as [string, string]
    const line = /^lines\[(\d+)\]/.exec(field)
    return line ? `${Number(line[1]) + 1}번째 줄: ${message}` : message
}

// 결과 확인을 시작한 이유. 띠 문구와 '아직 처리 전'일 때 판정이 다름
export type LockCause = 'unknown' | 'applied' // 응답 없음, 503 / 422 이미 반영됨

// 보관하는 잠금. since는 처리가 서버에 반영된 뒤의 시각
type OrderLock<A extends string> =
    | { kind: 'checking'; action: A; cause: LockCause } // 결과 확인 중
    | { kind: 'unconfirmed'; action: A; cause: LockCause } // 결과 확인도 실패. 결과 확인으로만 풂
    | { kind: 'stale'; action: A; since: number } // 결과는 앎. 화면 데이터가 since보다 이르면 처리 전 데이터라 잠금

// 화면이 보는 잠금(그 화면 데이터로 걸러 냄)
export type LockView<A extends string = string> =
    | { kind: 'checking' | 'unconfirmed'; action: A; cause: LockCause }
    | { kind: 'stale'; action: A }

// 복구 상태를 쓰는 화면의 데이터(상세 조회 또는 목록 조회)
export type RecoveryView = {
    dataUpdatedAt: number // 마지막으로 받은 시각(없으면 0). 실패한 다시 받기로는 안 바뀜
    isError: boolean // 마지막 받기가 실패
    isFetching: boolean // 지금 받는 중(오프라인으로 멈춘 건 아님)
    refetch: () => Promise<{ isError: boolean }> // 이 화면 데이터만 다시 받음
}

// 도메인마다 다른 것. A = 처리 이름, S = 주문 상태
export type RecoveryConfig<A extends string, S extends string> = {
    // 결과 확인용 상세 받기. 404면 null, 새로 받지 못하면 던짐
    useFetchOrder: () => (orderNumber: string) => Promise<{ status: S } | null>
    detailKey: (orderNumber: string) => QueryKey // 받은 시각과 404 여부를 읽을 상세 쿼리 키
    // 결과가 나오면 목록과 숫자를 다시 받게 함. 잠금을 바꾼 같은 틱에 불러야 '못 받음' 띠가 깜빡이지 않음
    refreshLists: (queryClient: QueryClient) => void
    // 결과 확인으로 반영을 알았을 때 더 다시 받을 것(재고 화면 등)
    refreshAfterDone?: (queryClient: QueryClient, action: A) => void
    fromStatus: Record<A, S> // 처리 전 상태
    doneStatuses: Record<A, readonly S[]> // 처리가 반영됐다고 볼 상태
    doneMessage: (action: A, orderNumber: string) => string
    notDoneMessage: (action: A, orderNumber: string) => string
}

// 로그인 세대: 사용자가 바뀔 때마다 올림. 그 전에 시작한 확인이 늦게 끝나도 새 사용자 화면에 쓰지 않게
let generation = 0
const clearers = new Set<() => void>()

// 사용자가 바뀌면(로그아웃, 다시 로그인 포함) 비움. 앞 사용자의 기록이 다음 사용자에게 넘어가지 않게
useAuthStore.subscribe((state, prev) => {
    if (prev.user?.employeeNumber === state.user?.employeeNumber) return
    generation += 1
    clearers.forEach((clear) => clear())
})

// 보낸 때의 로그인 세대. 응답이 늦게 왔을 때 그사이 사용자가 바뀌었으면 결과와 토스트를 버리려고
export const sessionGeneration = () => generation

// 도메인 하나의 복구 저장소와 훅을 만듦. Body: 고정 본문, Conflict: 대신 보여 줄 서버 답
export function createOrderRecovery<A extends string, S extends string, Body = never, Conflict = never>(config: RecoveryConfig<A, S>) {
    type Conflicted = { data: Conflict; since: number } // since 뒤에 상세를 받으면 버림
    type Snapshot = {
        locks: ReadonlyMap<string, OrderLock<A>>
        conflicts: ReadonlyMap<string, Conflicted>
        // 결과를 모른 처리의 본문. 한 주문에 처리는 한 번에 하나라 주문마다 하나
        fixedBodies: ReadonlyMap<string, Body>
    }
    type CheckDeps = {
        fetchOrder: (orderNumber: string) => Promise<{ status: S } | null>
        notify: (message: string) => void
        refreshLists: () => void
        refreshAfterDone: (action: A) => void
        receivedAt: (orderNumber: string) => number // 캐시에 있는 이 주문 상세를 받은 시각
    }

    const EMPTY: Snapshot = { locks: new Map(), conflicts: new Map(), fixedBodies: new Map() }

    // 바꿀 때마다 새 객체(useSyncExternalStore는 같은 객체면 다시 그리지 않음)
    let snapshot: Snapshot = EMPTY
    const listeners = new Set<() => void>()

    const subscribe = (listener: () => void) => {
        listeners.add(listener)
        return () => {
            listeners.delete(listener)
        }
    }
    const getSnapshot = () => snapshot

    const update = (next: Snapshot) => {
        snapshot = next
        listeners.forEach((listener) => listener())
    }

    clearers.add(() => update(EMPTY))

    const setLock = (orderNumber: string, lock: OrderLock<A> | null) => {
        const locks = new Map(snapshot.locks)
        if (lock) locks.set(orderNumber, lock)
        else locks.delete(orderNumber)
        update({ ...snapshot, locks })
    }

    const setConflict = (orderNumber: string, conflicted: Conflicted) => {
        update({ ...snapshot, conflicts: new Map(snapshot.conflicts).set(orderNumber, conflicted) })
    }

    // null이면 풂. 없는 것을 풀 때는 다시 그리지 않음(처리 성공마다 부름)
    const setFixedBody = (orderNumber: string, fixed: Body | null) => {
        if (fixed === null && !snapshot.fixedBodies.has(orderNumber)) return
        const fixedBodies = new Map(snapshot.fixedBodies)
        if (fixed !== null) fixedBodies.set(orderNumber, fixed)
        else fixedBodies.delete(orderNumber)
        update({ ...snapshot, fixedBodies })
    }

    // 결과 확인: 상세를 새로 받아 목표 상태면 완료, 아니면 되지 않음. 화면을 나가도 끝까지 가서 토스트에 주문 번호를 넣음.
    // 결과가 나오면 목록과 재고 화면도 다시 받음. 결과를 모르던 동안 받은 값은 처리 전일 수 있어서
    async function runCheck(orderNumber: string, action: A, cause: LockCause, deps: CheckDeps) {
        if (snapshot.locks.get(orderNumber)?.kind === 'checking') return // 다시 연 화면이 또 시작하지 않게
        const lock: OrderLock<A> = { kind: 'checking', action, cause }
        const started = generation
        setLock(orderNumber, lock)
        // 이 확인이 건 잠금이 그대로일 때만 결과를 씀
        const current = () => started === generation && snapshot.locks.get(orderNumber) === lock
        try {
            const order = await deps.fetchOrder(orderNumber)
            if (!current()) return
            const done = order !== null && config.doneStatuses[action].includes(order.status)
            // 422인데 아직 처리 전: 이 본문으로는 서버가 끝내지 않아 잠금을 두고 관리자 확인 안내(토스트 없음)
            if (!done && cause === 'applied' && order?.status === config.fromStatus[action]) {
                setLock(orderNumber, { kind: 'unconfirmed', action, cause })
                return
            }
            // 경계는 이 확인이 상세를 받은 시각. 확인을 시작한 시각이면 확인 중에 끝난 목록 조회가 반영 전 상태일 수 있음.
            // 고정 본문은 반영됐을 때만 풂(아직이면 다시 보낼 때 같은 내용으로만)
            setLock(orderNumber, done ? { kind: 'stale', action, since: deps.receivedAt(orderNumber) } : null)
            if (done) setFixedBody(orderNumber, null)
            deps.refreshLists()
            if (done) deps.refreshAfterDone(action)
            if (!order) return
            deps.notify(done ? config.doneMessage(action, orderNumber) : config.notDoneMessage(action, orderNumber))
        } catch (error) {
            if (!current()) return
            // 404는 이 사용자에게 없는 주문이라 확인을 끝냄. 그 밖의 실패는 아직 모름
            if (error instanceof ApiError && error.status === 404) {
                setLock(orderNumber, null)
                deps.refreshLists()
            } else setLock(orderNumber, { kind: 'unconfirmed', action, cause })
        }
    }

    // 화면 하나가 복구 상태를 읽고 기록함. only가 있으면 그 주문만(상세), 없으면 모든 주문(목록)
    function useOrderRecovery(view: RecoveryView, only?: string): OrderRecovery<A, Body, Conflict> {
        const queryClient = useQueryClient()
        const fetchOrder = config.useFetchOrder()
        const showToast = useToast()
        const { locks, conflicts, fixedBodies } = useSyncExternalStore(subscribe, getSnapshot)
        const deps = useMemo<CheckDeps>(
            () => ({
                fetchOrder,
                notify: (message) => showToast({ message }),
                refreshLists: () => config.refreshLists(queryClient),
                refreshAfterDone: (action) => config.refreshAfterDone?.(queryClient, action),
                receivedAt: (orderNumber) => queryClient.getQueryState(config.detailKey(orderNumber))?.dataUpdatedAt ?? Date.now(),
            }),
            [fetchOrder, showToast, queryClient],
        )

        // 확인 못 한 채 나갔다 다시 연 화면은 결과 확인을 다시 시작. 확인 중이면 runCheck가 두 번 시작하지 않음
        useEffect(() => {
            for (const [orderNumber, lock] of snapshot.locks) {
                if (lock.kind === 'unconfirmed' && (only === undefined || only === orderNumber)) void runCheck(orderNumber, lock.action, lock.cause, deps)
            }
        }, [only, deps])

        const lockOf = (orderNumber: string): LockView<A> | null => {
            const lock = locks.get(orderNumber)
            if (!lock) return null
            if (lock.kind !== 'stale') return { kind: lock.kind, action: lock.action, cause: lock.cause }
            return view.dataUpdatedAt >= lock.since ? null : { kind: 'stale', action: lock.action }
        }

        // 못 받음 띠는 보이는 데이터가 있고 다시 받기가 실패했거나 멈췄을 때만. 받는 중이면 곧 풀려서 안 띄움.
        // 실패 뒤 [다시 확인]으로 받는 동안은 isError가 그대로라 띠를 둠
        const staleShown = view.dataUpdatedAt > 0 && (view.isError || !view.isFetching)
        const notices = [...locks.keys()]
            .filter((orderNumber) => only === undefined || only === orderNumber)
            .flatMap((orderNumber) => {
                const lock = lockOf(orderNumber)
                return lock && (lock.kind !== 'stale' || staleShown) ? [{ orderNumber, lock }] : []
            })

        return {
            lockOf, // 이 주문의 처리 버튼을 잠글지
            notices,
            // 처리 거절 뒤 다시 받기도 실패했을 때 보여 줄 서버 답. 상세를 새로 받으면 null
            conflictOf: (orderNumber: string): Conflict | null => {
                const conflicted = conflicts.get(orderNumber)
                return conflicted && view.dataUpdatedAt < conflicted.since ? conflicted.data : null
            },

            // 결과를 모르는 실패(응답 없음, 503)나 422 이미 반영됨에서 부름
            start: (orderNumber: string, action: A, cause: LockCause = 'unknown') => void runCheck(orderNumber, action, cause, deps),

            // 처리 성공에서 부름. refreshFrom은 응답 뒤 진행 중인 조회를 끊은 시각이라 그 뒤 받은 데이터는 처리 뒤 상태.
            // 보낸 시각은 안 씀(보내기 전에 시작해 뒤에 끝난 조회가 처리 전 상태), 화면 쿼리 상태도 안 씀(화면을 나가면 다시 안 받음)
            succeed: (orderNumber: string, action: A, refreshFrom: number) => {
                setFixedBody(orderNumber, null)
                // 다시 받은 상세가 404면 없는 주문이라 잠그지 않음
                const detail = queryClient.getQueryState(config.detailKey(orderNumber))
                if (detail?.error instanceof ApiError && detail.error.status === 404 && detail.errorUpdatedAt >= refreshFrom) {
                    setLock(orderNumber, null)
                    return
                }
                setLock(orderNumber, { kind: 'stale', action, since: refreshFrom })
            },

            // 처리 거절(SO 재고 부족 409): 화면 데이터를 다시 받고(진행 중인 재조회는 cancelRefetch로 끊음),
            // 그것도 실패하면 서버가 준 값을 둠(화면을 나갔다 와도 남게)
            holdConflict: (orderNumber: string, data: Conflict) => {
                const started = generation
                void view.refetch().then((result) => {
                    if (started === generation && result.isError) setConflict(orderNumber, { data, since: Date.now() })
                })
            },

            // [다시 확인]: 확인 못 함이면 결과 확인을 다시, 못 받음이면 화면 데이터만 다시 받음. 처리 요청은 다시 보내지 않음
            retry: (orderNumber: string) => {
                const lock = lockOf(orderNumber)
                if (lock?.kind === 'unconfirmed') void runCheck(orderNumber, lock.action, lock.cause, deps)
                else if (lock?.kind === 'stale') void view.refetch()
            },

            // 고정 본문: 결과를 모르는 실패 뒤에 두고, 서버의 확정 거절(400, 409) 뒤에 풂. 다시 보낼 때 같은 내용으로만 보내려고.
            // 화면은 본문의 처리 이름을 보고 자기 처리 것만 씀
            fixedBodyOf: (orderNumber: string): Body | null => fixedBodies.get(orderNumber) ?? null,
            fixBody: (orderNumber: string, fixed: Body) => setFixedBody(orderNumber, fixed),
            releaseBody: (orderNumber: string) => setFixedBody(orderNumber, null),
        }
    }

    return useOrderRecovery
}

// 만든 훅이 돌려주는 것
export type OrderRecovery<A extends string, Body = never, Conflict = never> = {
    lockOf: (orderNumber: string) => LockView<A> | null
    notices: { orderNumber: string; lock: LockView<A> }[]
    conflictOf: (orderNumber: string) => Conflict | null
    start: (orderNumber: string, action: A, cause?: LockCause) => void
    succeed: (orderNumber: string, action: A, refreshFrom: number) => void
    holdConflict: (orderNumber: string, data: Conflict) => void
    retry: (orderNumber: string) => void
    fixedBodyOf: (orderNumber: string) => Body | null
    fixBody: (orderNumber: string, fixed: Body) => void
    releaseBody: (orderNumber: string) => void
}
