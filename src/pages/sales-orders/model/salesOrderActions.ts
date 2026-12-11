// SO-02 상세 버튼 · SO-01 · 04 행 메뉴가 같이 쓰는 '이 주문에 지금 할 수 있는 일'. 막는 건 서버이고(COM-05),
// 화면은 서버 권한과 같은 규칙을 여기 한 곳에서 읽어 버튼을 그리기만 함(백엔드 SO-04 '버튼은 서버 권한과 일치').
// 버튼은 다시 불러온 상태 + 권한으로만 그림(12/2) — 순수 함수라 상태 × 역할 표로 확인하기 쉬움
import type { SalesOrderDetail, SalesOrderStatus } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import { BRANCH, HQ, HQ_MANAGERS, type Role } from '@/shared/lib'

// 판단에 필요한 값만 — 상세(SalesOrderDetail)와 목록 줄이 서로 모양이 달라도 같은 함수를 쓰게.
// 목록 줄에는 지점과 작성자가 아직 없을 수 있음(확인 대기, 신다솔 ⑫). 모르면 그 값이 필요한 처리를 그리지 않음:
// 지점을 모르면 지점 처리(취소, 도착 확인) 없음, 작성자를 모르면 지점 직원의 취소 없음(지점장은 지점 전체라 그대로).
// 막는 건 서버라 덜 그리는 쪽이 안전하고, 상세(SO-02)에는 두 값이 늘 있어 거기서 처리할 수 있음
export type ActionTarget = {
    status: SalesOrderStatus
    branchCode?: string // 요청 지점(= 수령 창고 코드)
    requesterEmployeeNumber?: string // 작성자 사번 — 지점 직원은 본인 작성 건만 취소(FR-SO-11)
}

export type SalesOrderActions = {
    approve: boolean // 승인 · 거절 — 관리 권한(ADMIN · HQ_MANAGER, HQ_STAFF 제외) + 요청됨(FR-SO-06 · 07)
    reject: boolean
    ship: boolean // 출고 처리(→ SO-03) — 본사 전체 + 승인됨(FR-SO-09)
    cancel: boolean // 취소 — 승인됨에서 지점장은 자기 지점 전체, 지점 직원은 본인 작성 건(FR-SO-11 · AC-16). 본사 취소 없음
    arrive: boolean // 도착 확인(→ SO-06) — 자기 지점 + 출고됨(FR-SO-10)
    reorder: boolean // 발주 요청 등록(→ SO-05 빈 양식) — 자기 지점 + 거절됨 · 취소됨(FR-SO-07 · AC-11, 새 번호로 접수)
}

// 상세에서 판단 값만 꺼냄 — 상세 버튼(SO-02)과 출고 처리(SO-03)가 같이 씀(#68)
export const actionTargetOf = (order: SalesOrderDetail): ActionTarget => ({
    status: order.status,
    branchCode: order.toWarehouseCode,
    requesterEmployeeNumber: order.requestedBy,
})

const has = (roles: readonly Role[], role: Role) => roles.includes(role)

export function actionsFor(target: ActionTarget, user: Pick<AuthUser, 'role' | 'tenancyCode' | 'employeeNumber'>): SalesOrderActions {
    const { status } = target
    const canDecide = has(HQ_MANAGERS, user.role) && status === 'REQUESTED'
    // 지점 역할이 자기 지점 주문을 볼 때만 — 다른 지점 주문은 서버가 404라 오지 않지만, 규칙은 그대로 적어 둠.
    // 값이 없으면(undefined) 로그인 사용자 값과 같지 않아 false
    const ownBranch = has(BRANCH, user.role) && user.tenancyCode === target.branchCode
    const isWriter = user.employeeNumber === target.requesterEmployeeNumber
    return {
        approve: canDecide,
        reject: canDecide,
        ship: has(HQ, user.role) && status === 'APPROVED',
        cancel: ownBranch && status === 'APPROVED' && (user.role === 'BRANCH_MANAGER' || isWriter),
        arrive: ownBranch && status === 'SHIPPED',
        reorder: ownBranch && (status === 'REJECTED' || status === 'CANCELED'),
    }
}

// 상세 모달에서 보내는 처리 요청(승인, 거절, 취소, SO-02)과 화면이 따로 있는 처리(출고 SO-03, 도착 SO-06).
// 처리 결과 확인(CM-08)과 토스트가 같이 씀. 아래 표는 Record라 처리를 더하면 칸을 빠뜨렸을 때 타입 검사가 알려 줌
export type DetailAction = 'approve' | 'reject' | 'cancel'
export type OrderAction = DetailAction | 'ship' | 'arrive'
// 이름은 띠 제목과 문장('{이름}했지만', '{이름} 요청의')과 성공 토스트에 들어감 — 뒤에 조사를 바로 붙이지 않는 자리만 씀(SO-06 설계 결정 ⑩)
export const ACTION_LABEL: Record<OrderAction, string> = {
    approve: '승인',
    reject: '거절',
    cancel: '취소',
    ship: '출고',
    arrive: '도착 확인',
}

// 처리 전 상태 — 서버가 이 상태에서만 받음(FR-SO-06, 07, 09, 10, 11)
export const ACTION_FROM_STATUS: Record<OrderAction, SalesOrderStatus> = {
    approve: 'REQUESTED',
    reject: 'REQUESTED',
    cancel: 'APPROVED',
    ship: 'APPROVED',
    arrive: 'SHIPPED',
}

// 처리가 반영됐다고 보는 상태 — 결과 확인(CM-08)이 다시 받은 상태가 이 중 하나면 완료. 출고는 확인을 못 한 사이 지점이 도착 확인까지
// 했을 수 있어(SO-06이 곧이어 하는 정상 흐름) 도착완료도 넣음. 그러지 않으면 '되지 않았습니다'로 잘못 끝남(SO-03 설계 3-6, #68).
// 승인도 같은 이유로 승인 뒤에만 갈 수 있는 상태(출고됨, 도착완료, 지점 취소 — 취소는 승인됨에서만, FR-SO-11, AC-16)를 넣음(PR #70 리뷰).
// 처리 바로 뒤 상태를 맨 앞에 둠(읽기 쉽게. 띠 문구는 이 값을 쓰지 않음 — SO-06 설계 결정 ⑩)
export const ACTION_DONE_STATUSES: Record<OrderAction, readonly SalesOrderStatus[]> = {
    approve: ['APPROVED', 'SHIPPED', 'RECEIVED', 'CANCELED'],
    reject: ['REJECTED'],
    cancel: ['CANCELED'],
    ship: ['SHIPPED', 'RECEIVED'],
    arrive: ['RECEIVED'], // 도착완료 뒤로 가는 상태가 없음(D-07)
}

// 재고를 바꾸는 처리 — 결과 확인으로 반영을 알게 되면 재고 화면도 다시 받음. 출고는 본사 재고를 빼고(FR-SO-09),
// 도착은 받은 수량만 지점 재고에 더함(FR-SO-10, FR-IF-02)
export const changesStock = (action: OrderAction) => action === 'ship' || action === 'arrive'

// 성공 토스트(명세에 문구가 없어 웹이 정함, 12/9 SO-02 설계 결정 4). 확인 모달로 성공했을 때와 CM-08로 확인했을 때 같은 문구
export const actionDoneMessage = (action: OrderAction, soNumber: string) => `${soNumber} 발주 요청을 ${ACTION_LABEL[action]}했습니다.`

// 결과 확인에서 반영되지 않은 것으로 보일 때. 출고와 도착은 Sales가 아직 확인 중일 수 있어(FR-IF-04, COM-05) '되지 않았습니다'로
// 단정하지 않고, 다시 보낼 때 같은 본문이어야 한다고 알림(명세 SO-03 '같은 출고일로만', SO-06 '같은 수량과 도착일로만',
// SO-03 설계 결정 ⑥). 도착 문구를 따로 둔 이유는 하나 더: 아래 공통 문구에 넣으면 '도착 확인되지 않았습니다'로 어색해짐
export function actionNotDoneMessage(action: OrderAction, soNumber: string) {
    if (action === 'ship') {
        return `${soNumber} 발주 요청이 아직 출고됨으로 바뀌지 않았습니다. 상태를 확인한 뒤 같은 출고일로 다시 시도해 주세요.`
    }
    if (action === 'arrive') {
        return `${soNumber} 발주 요청이 아직 도착완료로 바뀌지 않았습니다. 상태를 확인한 뒤 같은 수량과 도착일로 다시 시도해 주세요.`
    }
    return `${soNumber} 발주 요청이 ${ACTION_LABEL[action]}되지 않았습니다. 지금 상태를 확인한 뒤 다시 시도해 주세요.`
}

// 행 메뉴(SO-01, SO-04) 항목 — 상세 버튼과 같은 actionsFor를 읽어 '상세' 아래에 일반 항목, 구분선, 위험 항목 순으로(화면 명세
// 목록 표 공통 7). 본사: 요청됨 승인 / 거절, 승인됨 출고 처리. 지점: 승인됨 취소, 출고됨 도착 확인. 재요청([발주 요청 등록])은 명세의
// 행 메뉴에 없어 넣지 않음. 지점 메뉴의 글자는 명세대로 '취소'(상세 버튼은 '발주 취소')
export type RowAction = 'approve' | 'ship' | 'arrive' | 'reject' | 'cancel'
export const ROW_ACTION_LABEL: Record<RowAction, string> = {
    approve: '승인',
    ship: '출고 처리',
    arrive: '도착 확인',
    reject: '거절',
    cancel: '취소',
}

const GENERAL_ROW_ACTIONS = ['approve', 'ship', 'arrive'] as const
const DANGER_ROW_ACTIONS = ['reject', 'cancel'] as const

export const rowActionsOf = (actions: SalesOrderActions) => ({
    general: GENERAL_ROW_ACTIONS.filter((action) => actions[action]),
    danger: DANGER_ROW_ACTIONS.filter((action) => actions[action]), // 되돌리기 어려운 동작 — 빨간 글자, 앞에 구분선
})
