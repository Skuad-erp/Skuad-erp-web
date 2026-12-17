// 주문별 복구 상태(#62, PR #65 리뷰 4차) — 처리 요청 뒤 화면이 맞는 상태를 아직 모르는 주문을 주문 번호별로 화면 밖에 둠.
// 상세를 나갔다 다시 열거나 목록과 상세를 오가도 같은 주문의 잠금과 띠가 이어지게(화면 명세 CM 공통 '확인 전까지 같은 주문의
// 처리 버튼 비활성'). 컴포넌트 상태에 두면 화면을 새로 만들 때 사라짐(리뷰 3차 Trivial, 4차 Minor 2건).
// 상세와 목록 행 메뉴가 같이 씀 — 목록에서 잠근 주문을 상세로 열어도, 그 반대도 같은 잠금.
// - 결과 확인 중(CM-08): 처리 요청이 응답 없이 끝나거나 503 → 상세를 다시 받아 바뀐 상태로 결과를 정함. 확인도 실패하면 '확인 못 함'
// - 처리했지만 못 받음: 결과는 아는데 화면 데이터가 처리 전 것 → 그 화면이 새 데이터를 받을 때까지 잠금(PR #65 리뷰 1차)
// - 대신 보여 줄 서버 답(conflict): 처리 거절 뒤 다시 받기도 실패 → 서버가 준 값으로 띠와 잠금(SO 승인, 출고의 재고 부족 줄, 12/9 설계 결정 1)
// - 고정 본문: 결과를 모르는 처리의 보낸 본문 — 다시 보낼 때 같은 내용으로만(명세 SO-03 '같은 출고일로만', SO-06 '같은 수량과
//   도착일로만', PO 입고 '같은 입고일로만')
// 발주 요청(SO)과 구매 주문(PO)이 같은 장치를 써서 pages에서 features로 옮기고, 도메인마다 다른 것(상세 받기, 무효화할 키,
// 처리별 바뀐 뒤 상태, 문구)은 createOrderRecovery 설정으로 받음(#79). 저장소는 설정마다 따로(SO 잠금과 PO 잠금은 섞이지 않음).
// 보관: 모듈의 Map + useSyncExternalStore, 사용자가 바뀌면(로그아웃 포함) 비움. 다른 안: Zustand 스토어 하나 더 — 전역 클라이언트
// 상태는 로그인 정보만(12/2 결정) / 쿼리 캐시에 넣기 — 서버 데이터가 아니고, 무효화와 자동 정리(gcTime)에 얽힘
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useQueryClient, type QueryClient, type QueryKey } from '@tanstack/react-query'
import { ApiError, isOutcomeUnknown } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'

// 의존 서비스 503: Sales, Procurement가 Item, Inventory를 부르지 못했다는 답. 코드와 details.service가 같아 처리 종류로 나눔(#118)
// - 제출, 승인, 작성, 수정, 확정: 저장 전에 던져 '반영 안 됨'이 확정(Sales SalesOrderService, Procurement PurchaseOrderService)
// - 출고, 도착, 입고: 진행 정보를 먼저 저장하고 Inventory 재고 반영을 부르다 시간 초과 등이 나도 같은 코드라 결과 모름
//   (같은 본문으로 다시 보내면 서버가 Inventory 결과를 찾아 한 번만 반영)
const DEPENDENCY_UNAVAILABLE: readonly string[] = ['SO_DEPENDENCY_UNAVAILABLE', 'PO_DEPENDENCY_UNAVAILABLE']

// 같은 주문의 같은 처리가 다른 내용으로 이미 반영됐다는 답(422 STOCK_CHANGE_KEY_MISMATCH, Inventory). 재고를 바꾸는 처리만 받음.
// 서버(Sales, Procurement)는 이 뒤 주문을 스스로 끝내지 않음(같은 키로 다른 본문이 반영돼 이 본문으로는 끝낼 수 없음, #118).
// 결과 확인(CM-08)으로 상태를 다시 받되(다른 곳에서 보낸 처리가 끝났을 수 있음), 아직 처리 전 상태면 다시 보내라고 하지 않고
// 관리자 확인을 안내(SO-03 설계 결정 ⑤, RecoveryNotice)
export const isAlreadyApplied = (error: unknown) =>
    error instanceof ApiError && error.status === 422 && error.code === 'STOCK_CHANGE_KEY_MISMATCH'

// 처리 요청 실패 나누기 — 처리 실행(useActionRunner)과 양식이 있는 처리(거절 모달, 출고, 도착)가 같이 씀
// - unknown: 응답 없음, 503 — 서버가 받았는지 모름(CM-08). '반영 안 됨'이 확정된 503(세션 확인, 재고를 안 바꾸는 처리의 의존 서비스)은 빼고.
//   재고를 바꾸는 처리는 그 밖의 5xx도
// - silent: 정지, 비밀번호 변경 필요(http 인터셉터가 로그인 화면이나 강제 변경 화면으로 옮김), ApiError가 아닌 코드 버그(콘솔에만)
// - refused: 서버가 받지 않았다는 답(이미 처리됨, 권한 없음, 재고 부족 등) — 서버 문구 토스트
// changesStock: 재고를 바꾸는 처리(출고, 도착, 입고)면 true — 의존 서비스 503과 그 밖의 5xx도 결과 모름
export function failureOf(error: unknown, { changesStock = false }: { changesStock?: boolean } = {}): 'unknown' | 'silent' | 'refused' {
    if (isOutcomeUnknown(error, changesStock ? [] : DEPENDENCY_UNAVAILABLE)) return 'unknown'
    if (!(error instanceof ApiError)) return 'silent'
    // 재고를 바꾸는 처리의 그 밖 5xx(503은 위에서 나눔): Inventory에 반영한 뒤 주문 저장이 실패하면(DB 오류 500) 재고만 바뀌고 주문은
    // 그대로. 같은 본문으로 다시 보내면 서버가 Inventory 결과를 찾아 주문을 끝냄(Sales shipSalesOrder, Procurement receivePurchaseOrder)
    if (changesStock && error.status >= 500 && error.status !== 503) return 'unknown'
    if (error.code === 'AUTH_ACCOUNT_SUSPENDED' || error.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') return 'silent'
    return 'refused'
}

// 본문 없는 처리(확정, 승인, 취소)의 거절 토스트 문구: 서버 message. 다만 400 VALIDATION_ERROR는 맨 위 message가 늘
// '요청 값이 올바르지 않습니다.'이고 이유는 details에만 있어서(Procurement 확정 cc5e74a, #93) details의 첫 서버 문구를 보임.
// 이 처리들은 붙일 칸이 없어서. 줄 오류(lines[i]...)는 앞에 'N번째 줄: '(PO-02 양식의 줄 오류 토스트와 같은 꼴).
// 다른 안: 화면이 칸 이름으로 이유 문구를 새로 씀 — 서버 문구를 그대로 쓰는 규칙(12/2)과 어긋나고 서버가 칸을 늘리면 따라가야 함
export function refusalMessage(error: ApiError): string {
    const details = error.details
    if (error.code !== 'VALIDATION_ERROR' || typeof details !== 'object' || details === null || Array.isArray(details)) return error.message
    const first = Object.entries(details).find(([, message]) => typeof message === 'string' && message !== '')
    if (!first) return error.message
    const [field, message] = first as [string, string]
    const line = /^lines\[(\d+)\]/.exec(field)
    return line ? `${Number(line[1]) + 1}번째 줄: ${message}` : message
}

// 결과 확인을 시작한 이유 — 띠 문구와 '아직 처리 전'일 때의 판정이 다름
export type LockCause = 'unknown' | 'applied' // 응답 없음, 503 / 422 이미 반영됨

// 보관하는 잠금 세 가지. since는 '처리 결과가 서버에 반영된 뒤의 시각' — 화면마다 자기 데이터를 받은 시각(dataUpdatedAt)이
// 이보다 이르면 처리 전 데이터로 보고 잠금, 같거나 늦으면 풀림(상세는 상세 조회, 목록은 목록 조회의 시각으로 따로 판단)
type OrderLock<A extends string> =
    | { kind: 'checking'; action: A; cause: LockCause } // 결과 확인 중
    | { kind: 'unconfirmed'; action: A; cause: LockCause } // 결과 확인도 실패 — [다시 확인]. 데이터와 상관없이 결과 확인만 풂
    | { kind: 'stale'; action: A; since: number } // 결과는 앎 — 화면 데이터가 since보다 이르면 잠금

// 화면이 보는 잠금 — 그 화면 데이터로 걸러 낸 것
export type LockView<A extends string = string> =
    | { kind: 'checking' | 'unconfirmed'; action: A; cause: LockCause }
    | { kind: 'stale'; action: A }

// 복구 상태를 쓰는 화면의 데이터(상세 조회 또는 목록 조회)
export type RecoveryView = {
    dataUpdatedAt: number // 이 화면 데이터를 마지막으로 받은 시각(없으면 0) — 실패한 다시 받기로는 바뀌지 않음
    isError: boolean // 마지막 받기가 실패
    isFetching: boolean // 지금 받는 중(오프라인으로 멈춘 건 아님)
    refetch: () => Promise<{ isError: boolean }> // 이 화면 데이터만 다시 받음
}

// 도메인마다 다른 것. A = 처리 이름, S = 주문 상태
export type RecoveryConfig<A extends string, S extends string> = {
    // 결과 확인에 쓰는 상세 받기 훅 — 돌려준 함수는 상세를 새로 받아 줌(404면 null). 새로 받지 못하면 던짐
    useFetchOrder: () => (orderNumber: string) => Promise<{ status: S } | null>
    detailKey: (orderNumber: string) => QueryKey // 상세 쿼리 키 — 받은 시각과 404 여부를 읽음
    // 결과가 나오면 목록과 숫자를 다시 받게 함 — 잠금을 바꾼 같은 틱에 부름(다음 렌더에서 목록이 이미 받는 중이라 '못 받음' 띠가
    // 깜빡이지 않게)
    refreshLists: (queryClient: QueryClient) => void
    // 결과 확인으로 처리가 반영된 걸 알았을 때 더 다시 받을 것(재고를 바꾸는 처리의 재고 화면 등). 없으면 뺌
    refreshAfterDone?: (queryClient: QueryClient, action: A) => void
    fromStatus: Record<A, S> // 처리 전 상태
    doneStatuses: Record<A, readonly S[]> // 처리가 반영됐다고 볼 상태
    doneMessage: (action: A, orderNumber: string) => string
    notDoneMessage: (action: A, orderNumber: string) => string
}

// 로그인 세대 — 사용자가 바뀔 때마다 올림. 그 전에 시작한 확인이 늦게 끝나도 새 사용자 화면에 쓰지 않게.
// 저장소마다 비우는 함수를 모아 두고 같은 자리에서 비움(세대를 올린 뒤 비우는 순서가 늘 같게)
let generation = 0
const clearers = new Set<() => void>()

// 로그인 사용자가 바뀌면(로그아웃, 다시 로그인 포함) 비움. 로그아웃한 동안 늦게 쓰인 기록이 다음 사용자에게 넘어가지 않게
// 다시 로그인할 때도 비움(#62 리뷰)
useAuthStore.subscribe((state, prev) => {
    if (prev.user?.employeeNumber === state.user?.employeeNumber) return
    generation += 1
    clearers.forEach((clear) => clear())
})

// 처리를 보낸 때의 로그인 세대 — 응답이 화면 밖에서 늦게 와도(mutateAsync), 그사이 로그아웃했거나 다른 사람이 로그인했으면
// 결과 기록과 토스트를 버리려고 보내기 전에 잡아 둠(#62 리뷰)
export const sessionGeneration = () => generation

// 도메인 하나의 복구 저장소와 그것을 읽는 훅을 만듦. Body = 고정 본문(처리 이름으로 가리는 합집합), Conflict = 대신 보여 줄 서버 답
export function createOrderRecovery<A extends string, S extends string, Body = never, Conflict = never>(config: RecoveryConfig<A, S>) {
    type Conflicted = { data: Conflict; since: number } // since 뒤에 상세를 받으면 버림(띠는 받은 상세로 그리는 게 먼저)
    type Snapshot = {
        locks: ReadonlyMap<string, OrderLock<A>>
        conflicts: ReadonlyMap<string, Conflicted>
        // 결과를 모른 처리의 본문 — 한 주문은 한 번에 처리 하나라(출고 결과를 알아야 도착을 함) 주문마다 하나만 둠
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

    // 바꿀 때마다 새 객체 — useSyncExternalStore는 같은 객체면 다시 그리지 않음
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

    // 결과 확인(CM-08) — 상세를 새로 받아, 바뀐 상태가 처리의 목표 상태면 완료, 아니면 되지 않음(그대로이거나 다른 사람이 먼저 다른
    // 처리를 함). 화면 밖에서 돌아 확인 중에 화면을 나가도 끝까지 가고, 결과 토스트는 어느 화면에 있든 띄움(그래서 문구에 주문 번호를 넣음).
    // 결과가 나오면 목록과 숫자를 다시 받게 함 — 결과를 모르던 동안 받은 목록은 처리 전 상태일 수 있어서.
    // 처리가 반영됐으면 설정의 refreshAfterDone도 — 응답이 없던 사이 서버가 늦게 반영하면, 그동안 재고 화면이 받은 값은 처리 전 숫자라서
    // (SO-03 설계 3-6, SO-06은 같은 이유로 지점 재고)
    async function runCheck(orderNumber: string, action: A, cause: LockCause, deps: CheckDeps) {
        if (snapshot.locks.get(orderNumber)?.kind === 'checking') return // 이미 확인 중 — 다시 연 화면이 또 시작하지 않게
        const lock: OrderLock<A> = { kind: 'checking', action, cause }
        const started = generation
        setLock(orderNumber, lock)
        // 이 확인이 건 잠금이 그대로일 때만 결과를 씀
        const current = () => started === generation && snapshot.locks.get(orderNumber) === lock
        try {
            const order = await deps.fetchOrder(orderNumber)
            if (!current()) return
            const done = order !== null && config.doneStatuses[action].includes(order.status)
            // 422(다른 내용으로 이미 반영됨)인데 아직 처리 전 상태 — 이 본문으로는 서버가 끝내지 않음. 다시 보내면 안 되는 답이라 잠금을 두고
            // [다시 확인]과 관리자 확인 안내, 토스트 없음(SO-03 설계 결정 ⑤, #118). 화면 데이터는 그대로라 목록도 다시 받지 않음
            if (!done && cause === 'applied' && order?.status === config.fromStatus[action]) {
                setLock(orderNumber, { kind: 'unconfirmed', action, cause })
                return
            }
            // 반영됐으면 이 확인이 상세를 받은 시각을 경계로 — 이 상세는 풀리고, 그 전에 받은 목록은 다시 받을 때까지 잠금(바로 아래
            // 무효화로 다시 받음). 확인을 시작한 시각으로 하지 않는 이유: 서버가 언제 반영했는지 몰라, 확인하는 동안 끝난 목록 조회가
            // 반영 전 상태일 수 있어서. 되지 않았으면 서버가 바꾸지 않았으니 잠금 없음. 고정 본문은 반영됐을 때만 풂 — 아직이면 다시
            // 보낼 때 같은 내용으로만(명세 SO-03, SO-06)
            setLock(orderNumber, done ? { kind: 'stale', action, since: deps.receivedAt(orderNumber) } : null)
            if (done) setFixedBody(orderNumber, null)
            deps.refreshLists()
            if (done) deps.refreshAfterDone(action)
            if (!order) return
            deps.notify(done ? config.doneMessage(action, orderNumber) : config.notDoneMessage(action, orderNumber))
        } catch (error) {
            if (!current()) return
            // 404는 '이 사용자에게 없는 주문'이라는 답이라 확인을 끝냄(상세는 찾을 수 없음으로 바뀜). 그 밖의 실패는 아직 모름
            if (error instanceof ApiError && error.status === 404) {
                setLock(orderNumber, null)
                deps.refreshLists()
            } else setLock(orderNumber, { kind: 'unconfirmed', action, cause })
        }
    }

    // 화면 하나(상세 또는 목록)가 복구 상태를 읽고 기록함. only가 있으면 그 주문만(상세), 없으면 모든 주문(목록)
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

        // 확인 못 한 채 나갔다 다시 연 화면 — 결과 확인을 다시 시작(띠는 '확인하고 있습니다'로). 확인 중에 다시 열었으면 그 확인이
        // 끝나기를 기다림(runCheck가 두 번 시작하지 않음). 목록은 확인 못 한 주문 모두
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

        // 띠 — 확인 중과 확인 못 함은 늘. 처리했지만 못 받음은 보이는 데이터가 있고, 다시 받기가 실패했거나 멈췄을 때만 — 처음
        // 받는 중이면 곧 풀려서 띠를 안 띄움(다른 화면에서 처리한 뒤 이 화면으로 오면 받는 동안 그 줄만 잠금). 실패 뒤 [다시 확인]으로
        // 받는 중에는 띠를 두고 버튼만 잠금(isError가 받는 동안 그대로라)
        const staleShown = view.dataUpdatedAt > 0 && (view.isError || !view.isFetching)
        const notices = [...locks.keys()]
            .filter((orderNumber) => only === undefined || only === orderNumber)
            .flatMap((orderNumber) => {
                const lock = lockOf(orderNumber)
                return lock && (lock.kind !== 'stale' || staleShown) ? [{ orderNumber, lock }] : []
            })

        return {
            lockOf, // 이 주문의 처리 버튼(메뉴)을 잠글지 — 잠금이 있으면 그 종류
            notices,
            // 처리 거절 뒤 다시 받기도 실패했을 때 대신 보여 줄 서버 답(SO는 재고 부족 줄). 그 뒤 화면이 상세를 새로 받으면 null
            conflictOf: (orderNumber: string): Conflict | null => {
                const conflicted = conflicts.get(orderNumber)
                return conflicted && view.dataUpdatedAt < conflicted.since ? conflicted.data : null
            },

            // 결과를 모르는 실패(응답 없음, 503)나 422 이미 반영됨에서 부름
            start: (orderNumber: string, action: A, cause: LockCause = 'unknown') => void runCheck(orderNumber, action, cause, deps),

            // 처리 성공에서 부름(처리 훅이 다시 받기를 기다린 뒤). 경계는 처리 훅이 준 refreshFrom — 응답 뒤 진행 중인 조회를 끊은 시각이라
            // 그 뒤에 받은 데이터는 처리 뒤 상태(SalesOrderActionOutcome 주석). 다시 받은 화면은 풀리고, 다시 받기가 실패했거나 멈춘 화면,
            // 그 전에 받아 둔 다른 화면(나간 화면, 같은 목록의 다른 페이지)은 다시 받을 때까지 잠금. 이 화면 쿼리 상태로 경계를 정하지 않는
            // 이유: 응답 전에 화면을 나가거나 페이지가 바뀌면 그 쿼리는 다시 받지 않아 틀린 경계가 됨(#62 리뷰). 보낸 시각을 쓰지 않는 이유:
            // 보내기 전에 시작해 보낸 뒤에 끝난 조회는 처리 전 상태를 담고 있어서(PR #65 리뷰 2차)
            // 처리가 끝났으니 고정 본문도 풂
            succeed: (orderNumber: string, action: A, refreshFrom: number) => {
                setFixedBody(orderNumber, null)
                // 처리 뒤 다시 받은 상세가 404면 '이 사용자에게 없는 주문'이라는 답이라 잠그지 않음(상세는 찾을 수 없음으로 바뀜)
                const detail = queryClient.getQueryState(config.detailKey(orderNumber))
                if (detail?.error instanceof ApiError && detail.error.status === 404 && detail.errorUpdatedAt >= refreshFrom) {
                    setLock(orderNumber, null)
                    return
                }
                setLock(orderNumber, { kind: 'stale', action, since: refreshFrom })
            },

            // 처리 거절(SO 재고 부족 409) — 화면 데이터를 다시 받아 결과를 기다림(상세는 데이터가 있어 이 refetch가 훅이 건 재조회를 끊고
            // 새로 받음 — cancelRefetch). 그것도 실패하면 서버가 준 값을 둠 — 화면을 나갔다 와도 남게(PR #65 리뷰 4차 ①)
            holdConflict: (orderNumber: string, data: Conflict) => {
                const started = generation
                void view.refetch().then((result) => {
                    if (started === generation && result.isError) setConflict(orderNumber, { data, since: Date.now() })
                })
            },

            // [다시 확인] — 확인 못 함이면 결과 확인을 다시, 처리했지만 못 받음이면 이 화면 데이터만 다시 받음. 처리 요청(POST)은 다시 보내지 않음
            retry: (orderNumber: string) => {
                const lock = lockOf(orderNumber)
                if (lock?.kind === 'unconfirmed') void runCheck(orderNumber, lock.action, lock.cause, deps)
                else if (lock?.kind === 'stale') void view.refetch()
            },

            // 고정 본문 — 처리 화면이 결과를 모르는 실패 뒤에 두고(fixBody), 서버의 확정 거절(400, 409) 뒤에 풂(releaseBody).
            // 성공, 결과 확인 완료, 사용자가 바뀔 때는 여기서 풂. 모듈 Map이라 이 탭을 새로 고쳐도 풀림.
            // 화면은 본문의 처리 이름을 보고 자기 처리의 본문만 씀(SO-03은 'ship'일 때 출고일)
            fixedBodyOf: (orderNumber: string): Body | null => fixedBodies.get(orderNumber) ?? null,
            fixBody: (orderNumber: string, fixed: Body) => setFixedBody(orderNumber, fixed),
            releaseBody: (orderNumber: string) => setFixedBody(orderNumber, null),
        }
    }

    return useOrderRecovery
}

// 만든 훅이 돌려주는 것 — 처리 실행(useActionRunner)과 화면 props의 타입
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
