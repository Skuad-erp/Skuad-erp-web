// 주문별 복구 상태(#62, PR #65 리뷰 4차) — 처리 요청 뒤 화면이 맞는 상태를 아직 모르는 주문을 주문 번호별로 화면 밖에 둠.
// 상세를 나갔다 다시 열거나 목록과 상세를 오가도 같은 주문의 잠금과 띠가 이어지게(화면 명세 CM 공통 '확인 전까지 같은 주문의
// 처리 버튼 비활성'). 컴포넌트 상태에 두면 화면을 새로 만들 때 사라짐(리뷰 3차 Trivial, 4차 Minor 2건).
// 상세(SO-02)와 목록 행 메뉴(SO-01, SO-04)가 같이 씀 — 목록에서 잠근 주문을 상세로 열어도, 그 반대도 같은 잠금.
// - 결과 확인 중(CM-08): 처리 요청이 응답 없이 끝나거나 503 → 상세를 다시 받아 바뀐 상태로 결과를 정함. 확인도 실패하면 '확인 못 함'
// - 처리했지만 못 받음: 결과는 아는데 화면 데이터가 처리 전 것 → 그 화면이 새 데이터를 받을 때까지 잠금(PR #65 리뷰 1차)
// - 재고 부족 대체 줄: 승인 409 뒤 다시 받기도 실패 → 서버가 준 부족 목록으로 띠와 [승인] 잠금(12/9 설계 결정 1)
// - 고정 본문: 출고, 도착 결과를 모르면(응답 없음, 503) 보낸 본문 — 다시 보낼 때 같은 내용으로만(명세 SO-03 '같은 출고일로만',
//   SO-06 '같은 수량과 도착일로만', SO-03 설계 결정 ②, SO-06 설계 결정 ⑤, #68, #75)
// 보관: 모듈의 Map + useSyncExternalStore, 사용자가 바뀌면(로그아웃 포함) 비움. 다른 안: Zustand 스토어 하나 더 — 전역 클라이언트
// 상태는 로그인 정보만(12/2 결정) / 쿼리 캐시에 넣기 — 서버 데이터가 아니고, 무효화와 자동 정리(gcTime)에 얽힘
import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
    ApiError,
    cancelSalesOrderRefetches,
    salesOrderKeys,
    stockKeys,
    useFetchSalesOrder,
    type ArriveSalesOrderBody,
    type SalesOrderDetail,
    type ShipSalesOrderBody,
} from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'
import {
    ACTION_DONE_STATUSES,
    ACTION_FROM_STATUS,
    actionDoneMessage,
    actionNotDoneMessage,
    changesStock,
    type OrderAction,
} from './salesOrderActions'
import type { ShortageRow } from './salesOrderDetail'

// 결과를 모르는 실패: 응답 없음(http.ts가 status 0으로 만듦)과 503. 그 밖의 실패는 서버가 받지 않았다는 답이라 토스트 + 재조회
export const isOutcomeUnknown = (error: unknown) => error instanceof ApiError && (error.status === 0 || error.status === 503)

// 같은 처리가 이미 반영됐다는 답(422 STOCK_CHANGE_KEY_MISMATCH, 설계 5장 '다시 보내지 않고 새로고침 안내'). 출고(이후 도착)만 받음.
// 처음 요청이 반영됐다는 뜻이라 결과 확인(CM-08)으로 상태를 다시 받되, 아직 처리 전 상태면 다시 보내라고 하지 않음(SO-03 설계 결정 ⑤)
export const isAlreadyApplied = (error: unknown) =>
    error instanceof ApiError && error.status === 422 && error.code === 'STOCK_CHANGE_KEY_MISMATCH'

// 결과 확인을 시작한 이유 — 띠 문구와 '아직 처리 전'일 때의 판정이 다름
export type LockCause = 'unknown' | 'applied' // 응답 없음, 503 / 422 이미 반영됨

// 보관하는 잠금 세 가지. since는 '처리 결과가 서버에 반영된 뒤의 시각' — 화면마다 자기 데이터를 받은 시각(dataUpdatedAt)이
// 이보다 이르면 처리 전 데이터로 보고 잠금, 같거나 늦으면 풀림(상세는 상세 조회, 목록은 목록 조회의 시각으로 따로 판단)
type OrderLock =
    | { kind: 'checking'; action: OrderAction; cause: LockCause } // 결과 확인 중
    | { kind: 'unconfirmed'; action: OrderAction; cause: LockCause } // 결과 확인도 실패 — [다시 확인]. 데이터와 상관없이 결과 확인만 풂
    | { kind: 'stale'; action: OrderAction; since: number } // 결과는 앎 — 화면 데이터가 since보다 이르면 잠금

type Shortage = { rows: ShortageRow[]; since: number } // since 뒤에 상세를 받으면 버림(띠는 받은 상세로 그리는 게 먼저)

// 결과를 모른 처리의 본문 — action으로 어느 처리의 본문인지 가림(합집합 타입이라 action을 보면 body 모양이 좁혀짐).
// 한 주문은 한 번에 처리 하나라(출고 결과를 알아야 도착을 함) 주문마다 하나만 둠
export type FixedBody = { action: 'ship'; body: ShipSalesOrderBody } | { action: 'arrive'; body: ArriveSalesOrderBody }

// 화면이 보는 잠금 — 그 화면 데이터로 걸러 낸 것
export type LockView =
    | { kind: 'checking' | 'unconfirmed'; action: OrderAction; cause: LockCause }
    | { kind: 'stale'; action: OrderAction }

// 복구 상태를 쓰는 화면의 데이터(상세 조회 또는 목록 조회)
export type RecoveryView = {
    dataUpdatedAt: number // 이 화면 데이터를 마지막으로 받은 시각(없으면 0) — 실패한 다시 받기로는 바뀌지 않음
    isError: boolean // 마지막 받기가 실패
    isFetching: boolean // 지금 받는 중(오프라인으로 멈춘 건 아님)
    refetch: () => Promise<{ isError: boolean }> // 이 화면 데이터만 다시 받음
}

type Snapshot = {
    locks: ReadonlyMap<string, OrderLock>
    shortages: ReadonlyMap<string, Shortage>
    fixedBodies: ReadonlyMap<string, FixedBody> // 주문별 고정 본문
}

const EMPTY: Snapshot = { locks: new Map(), shortages: new Map(), fixedBodies: new Map() }

// 바꿀 때마다 새 객체 — useSyncExternalStore는 같은 객체면 다시 그리지 않음
let snapshot: Snapshot = EMPTY
const listeners = new Set<() => void>()
let generation = 0 // 사용자가 바뀔 때마다 올림 — 그 전에 시작한 확인이 늦게 끝나도 새 사용자 화면에 쓰지 않게

function subscribe(listener: () => void) {
    listeners.add(listener)
    return () => {
        listeners.delete(listener)
    }
}

const getSnapshot = () => snapshot

function update(next: Snapshot) {
    snapshot = next
    listeners.forEach((listener) => listener())
}

function setLock(soNumber: string, lock: OrderLock | null) {
    const locks = new Map(snapshot.locks)
    if (lock) locks.set(soNumber, lock)
    else locks.delete(soNumber)
    update({ ...snapshot, locks })
}

function setShortage(soNumber: string, shortage: Shortage) {
    update({ ...snapshot, shortages: new Map(snapshot.shortages).set(soNumber, shortage) })
}

// null이면 풂. 없는 것을 풀 때는 다시 그리지 않음(처리 성공마다 부름)
function setFixedBody(soNumber: string, fixed: FixedBody | null) {
    if (fixed === null && !snapshot.fixedBodies.has(soNumber)) return
    const fixedBodies = new Map(snapshot.fixedBodies)
    if (fixed) fixedBodies.set(soNumber, fixed)
    else fixedBodies.delete(soNumber)
    update({ ...snapshot, fixedBodies })
}

// 로그인 사용자가 바뀌면(로그아웃, 다시 로그인 포함) 비움. 로그아웃한 동안 늦게 쓰인 기록이 다음 사용자에게 넘어가지 않게
// 다시 로그인할 때도 비움(#62 리뷰)
useAuthStore.subscribe((state, prev) => {
    if (prev.user?.employeeNumber === state.user?.employeeNumber) return
    generation += 1
    update(EMPTY)
})

// 처리를 보낸 때의 로그인 세대 — 응답이 화면 밖에서 늦게 와도(mutateAsync), 그사이 로그아웃했거나 다른 사람이 로그인했으면
// 결과 기록과 토스트를 버리려고 보내기 전에 잡아 둠(#62 리뷰)
export const sessionGeneration = () => generation

type CheckDeps = {
    fetchOrder: (soNumber: string) => Promise<SalesOrderDetail | null>
    notify: (message: string) => void
    refreshLists: () => void // 잠금을 바꾼 같은 틱에 부름 — 다음 렌더에서 목록이 이미 받는 중이라 '못 받음' 띠가 깜빡이지 않게
    refreshStock: () => void // 재고 화면(IV-01 목록, 숫자, 패널, 단건)을 다시 받게 함
    receivedAt: (soNumber: string) => number // 캐시에 있는 이 주문 상세를 받은 시각
}

// 결과 확인(CM-08) — 상세를 새로 받아, 바뀐 상태가 처리의 목표 상태면 완료, 아니면 되지 않음(그대로이거나 다른 사람이 먼저 다른 처리를 함).
// 화면 밖에서 돌아 확인 중에 화면을 나가도 끝까지 가고, 결과 토스트는 어느 화면에 있든 띄움(그래서 문구에 요청번호를 넣음).
// 결과가 나오면 목록과 숫자를 다시 받게 함 — 결과를 모르던 동안 받은 목록은 처리 전 상태일 수 있어서.
// 재고를 바꾸는 처리(출고, 도착)가 반영됐으면 재고도 — 응답이 없던 사이 Sales와 Inventory가 늦게 반영하면, 그동안 재고 화면이 받은 값은
// 처리 전 숫자라서(SO-03 설계 3-6, SO-06은 같은 이유로 지점 재고)
async function runCheck(soNumber: string, action: OrderAction, cause: LockCause, deps: CheckDeps) {
    if (snapshot.locks.get(soNumber)?.kind === 'checking') return // 이미 확인 중 — 다시 연 화면이 또 시작하지 않게
    const lock: OrderLock = { kind: 'checking', action, cause }
    const started = generation
    setLock(soNumber, lock)
    // 이 확인이 건 잠금이 그대로일 때만 결과를 씀
    const current = () => started === generation && snapshot.locks.get(soNumber) === lock
    try {
        const order = await deps.fetchOrder(soNumber)
        if (!current()) return
        const done = order !== null && ACTION_DONE_STATUSES[action].includes(order.status)
        // 422(이미 반영됨)인데 아직 처리 전 상태 — Sales가 아직 반영하지 않은 것. 다시 보내면 안 되는 답이라 잠금을 두고 [다시 확인],
        // 토스트 없음(SO-03 설계 결정 ⑤). 화면 데이터는 그대로라 목록도 다시 받지 않음
        if (!done && cause === 'applied' && order?.status === ACTION_FROM_STATUS[action]) {
            setLock(soNumber, { kind: 'unconfirmed', action, cause })
            return
        }
        // 반영됐으면 이 확인이 상세를 받은 시각을 경계로 — 이 상세는 풀리고, 그 전에 받은 목록은 다시 받을 때까지 잠금(바로 아래
        // 무효화로 다시 받음). 확인을 시작한 시각으로 하지 않는 이유: 서버가 언제 반영했는지 몰라, 확인하는 동안 끝난 목록 조회가
        // 반영 전 상태일 수 있어서. 되지 않았으면 서버가 바꾸지 않았으니 잠금 없음. 고정 본문은 반영됐을 때만 풂 — 아직이면 다시 보낼 때
        // 같은 내용으로만(명세 SO-03, SO-06)
        setLock(soNumber, done ? { kind: 'stale', action, since: deps.receivedAt(soNumber) } : null)
        if (done) setFixedBody(soNumber, null)
        deps.refreshLists()
        if (done && changesStock(action)) deps.refreshStock()
        if (!order) return
        deps.notify(done ? actionDoneMessage(action, soNumber) : actionNotDoneMessage(action, soNumber))
    } catch (error) {
        if (!current()) return
        // 404는 '이 사용자에게 없는 주문'이라는 답이라 확인을 끝냄(상세는 찾을 수 없음으로 바뀜). 그 밖의 실패는 아직 모름
        if (error instanceof ApiError && error.status === 404) {
            setLock(soNumber, null)
            deps.refreshLists()
        } else setLock(soNumber, { kind: 'unconfirmed', action, cause })
    }
}

// 화면 하나(상세 또는 목록)가 복구 상태를 읽고 기록함. only가 있으면 그 주문만(상세), 없으면 모든 주문(목록)
export function useOrderRecovery(view: RecoveryView, only?: string) {
    const queryClient = useQueryClient()
    const fetchOrder = useFetchSalesOrder()
    const showToast = useToast()
    const { locks, shortages, fixedBodies } = useSyncExternalStore(subscribe, getSnapshot)
    const deps = useMemo<CheckDeps>(
        () => ({
            fetchOrder,
            notify: (message) => showToast({ message }),
            // 진행 중인 목록, 숫자 조회는 끊고 같은 틱에 새로(cancelSalesOrderRefetches 주석 — 끊기가 바로 반영돼 무효화가 새 조회를
            // 시작함). 끊기를 기다리면 그사이 렌더에서 목록이 받는 중이 아니라 '못 받음' 띠가 잠깐 그려짐(#62 리뷰). 상세는 이 확인이 방금 받음
            refreshLists: () => {
                void cancelSalesOrderRefetches(queryClient)
                void queryClient.invalidateQueries({ queryKey: salesOrderKeys.lists })
                void queryClient.invalidateQueries({ queryKey: salesOrderKeys.summary })
            },
            // 처음 여는 재고 화면의 조회는 데이터가 없어 무효화가 끊지 않고 이어받으므로 먼저 끊음(처리 훅의 alsoRefresh와 같은 이유)
            refreshStock: () => {
                void queryClient.cancelQueries({ queryKey: stockKeys.all })
                void queryClient.invalidateQueries({ queryKey: stockKeys.all })
            },
            receivedAt: (soNumber) => queryClient.getQueryState(salesOrderKeys.detail(soNumber))?.dataUpdatedAt ?? Date.now(),
        }),
        [fetchOrder, showToast, queryClient],
    )

    // 확인 못 한 채 나갔다 다시 연 화면 — 결과 확인을 다시 시작(띠는 '확인하고 있습니다'로). 확인 중에 다시 열었으면 그 확인이
    // 끝나기를 기다림(runCheck가 두 번 시작하지 않음). 목록은 확인 못 한 주문 모두
    useEffect(() => {
        for (const [soNumber, lock] of snapshot.locks) {
            if (lock.kind === 'unconfirmed' && (only === undefined || only === soNumber)) void runCheck(soNumber, lock.action, lock.cause, deps)
        }
    }, [only, deps])

    const lockOf = (soNumber: string): LockView | null => {
        const lock = locks.get(soNumber)
        if (!lock) return null
        if (lock.kind !== 'stale') return { kind: lock.kind, action: lock.action, cause: lock.cause }
        return view.dataUpdatedAt >= lock.since ? null : { kind: 'stale', action: lock.action }
    }

    // 띠 — 확인 중과 확인 못 함은 늘. 처리했지만 못 받음은 보이는 데이터가 있고, 다시 받기가 실패했거나 멈췄을 때만 — 처음
    // 받는 중이면 곧 풀려서 띠를 안 띄움(다른 화면에서 처리한 뒤 이 화면으로 오면 받는 동안 그 줄만 잠금). 실패 뒤 [다시 확인]으로
    // 받는 중에는 띠를 두고 버튼만 잠금(isError가 받는 동안 그대로라)
    const staleShown = view.dataUpdatedAt > 0 && (view.isError || !view.isFetching)
    const notices = [...locks.keys()]
        .filter((soNumber) => only === undefined || only === soNumber)
        .flatMap((soNumber) => {
            const lock = lockOf(soNumber)
            return lock && (lock.kind !== 'stale' || staleShown) ? [{ soNumber, lock }] : []
        })

    return {
        lockOf, // 이 주문의 처리 버튼(메뉴)을 잠글지 — 잠금이 있으면 그 종류
        notices,
        // 승인 409 뒤 다시 받기도 실패했을 때의 부족 줄. 그 뒤 화면이 상세를 새로 받으면 null
        shortageOf: (soNumber: string) => {
            const shortage = shortages.get(soNumber)
            return shortage && view.dataUpdatedAt < shortage.since ? shortage.rows : null
        },

        // 결과를 모르는 실패(응답 없음, 503)나 422 이미 반영됨에서 부름
        start: (soNumber: string, action: OrderAction, cause: LockCause = 'unknown') => void runCheck(soNumber, action, cause, deps),

        // 처리 성공에서 부름(처리 훅이 다시 받기를 기다린 뒤). 경계는 처리 훅이 준 refreshFrom — 응답 뒤 진행 중인 조회를 끊은 시각이라
        // 그 뒤에 받은 데이터는 처리 뒤 상태(SalesOrderActionOutcome 주석). 다시 받은 화면은 풀리고, 다시 받기가 실패했거나 멈춘 화면,
        // 그 전에 받아 둔 다른 화면(나간 화면, 같은 목록의 다른 페이지)은 다시 받을 때까지 잠금. 이 화면 쿼리 상태로 경계를 정하지 않는
        // 이유: 응답 전에 화면을 나가거나 페이지가 바뀌면 그 쿼리는 다시 받지 않아 틀린 경계가 됨(#62 리뷰). 보낸 시각을 쓰지 않는 이유:
        // 보내기 전에 시작해 보낸 뒤에 끝난 조회는 처리 전 상태를 담고 있어서(PR #65 리뷰 2차)
        // 처리가 끝났으니 고정 본문도 풂
        succeed: (soNumber: string, action: OrderAction, refreshFrom: number) => {
            setFixedBody(soNumber, null)
            // 처리 뒤 다시 받은 상세가 404면 '이 사용자에게 없는 주문'이라는 답이라 잠그지 않음(상세는 찾을 수 없음으로 바뀜)
            const detail = queryClient.getQueryState(salesOrderKeys.detail(soNumber))
            if (detail?.error instanceof ApiError && detail.error.status === 404 && detail.errorUpdatedAt >= refreshFrom) {
                setLock(soNumber, null)
                return
            }
            setLock(soNumber, { kind: 'stale', action, since: refreshFrom })
        },

        // 승인 직전 재고 부족(409) — 화면 데이터를 다시 받아 결과를 기다림(상세는 데이터가 있어 이 refetch가 훅이 건 재조회를 끊고 새로
        // 받음 — cancelRefetch). 그것도 실패하면 서버가 준 부족 목록을 둠 — 화면을 나갔다 와도 남게(PR #65 리뷰 4차 ①)
        stockConflict: (soNumber: string, rows: ShortageRow[]) => {
            const started = generation
            void view.refetch().then((result) => {
                if (started === generation && result.isError && rows.length > 0) setShortage(soNumber, { rows, since: Date.now() })
            })
        },

        // [다시 확인] — 확인 못 함이면 결과 확인을 다시, 처리했지만 못 받음이면 이 화면 데이터만 다시 받음. 처리 요청(POST)은 다시 보내지 않음
        retry: (soNumber: string) => {
            const lock = lockOf(soNumber)
            if (lock?.kind === 'unconfirmed') void runCheck(soNumber, lock.action, lock.cause, deps)
            else if (lock?.kind === 'stale') void view.refetch()
        },

        // 고정 본문 — SO-03, SO-06이 결과를 모르는 실패 뒤에 두고(fixBody), 서버의 확정 거절(400, 409) 뒤에 풂(releaseBody).
        // 성공, 결과 확인 완료, 사용자가 바뀔 때는 여기서 풂. 모듈 Map이라 이 탭을 새로 고쳐도 풀림.
        // 화면은 action을 보고 자기 처리의 본문만 씀(SO-03은 'ship'일 때 출고일)
        fixedBodyOf: (soNumber: string) => fixedBodies.get(soNumber) ?? null,
        fixBody: (soNumber: string, fixed: FixedBody) => setFixedBody(soNumber, fixed),
        releaseBody: (soNumber: string) => setFixedBody(soNumber, null),
    }
}

export type OrderRecovery = ReturnType<typeof useOrderRecovery>
