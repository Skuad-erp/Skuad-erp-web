// 상세 버튼과 목록 행 메뉴가 같이 쓰는 '이 주문에 지금 할 수 있는 일'
// 막는 건 서버이고, 화면은 서버 권한과 같은 규칙으로 버튼만 그림
import type { SalesOrderDetail, SalesOrderStatus } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import { BRANCH, HQ, HQ_MANAGERS, type Role } from '@/shared/lib'

// 상세와 목록 줄의 모양이 달라도 같은 함수를 쓰게 판단에 필요한 값만 받음
export type ActionTarget = {
    status: SalesOrderStatus
    branchCode: string // 요청 지점(수령 창고 코드)
    requesterEmployeeNumber: string // 작성자 사번. 지점 직원은 본인 작성 건만 취소
}

export type SalesOrderActions = {
    approve: boolean // 승인, 거절: 관리 권한(HQ_STAFF 제외)이고 요청됨
    reject: boolean
    ship: boolean // 출고 처리: 본사 전체, 승인됨
    cancel: boolean // 승인됨에서 지점장은 자기 지점 전체, 지점 직원은 본인 작성 건. 본사 취소 없음
    arrive: boolean // 도착 확인: 자기 지점, 출고됨
    reorder: boolean // 발주 요청 등록(새 번호로 접수): 자기 지점, 거절됨이나 취소됨
}

export const actionTargetOf = (order: SalesOrderDetail): ActionTarget => ({
    status: order.status,
    branchCode: order.toWarehouseCode,
    requesterEmployeeNumber: order.requestedBy,
})

const has = (roles: readonly Role[], role: Role) => roles.includes(role)

export function actionsFor(target: ActionTarget, user: Pick<AuthUser, 'role' | 'tenancyCode' | 'employeeNumber'>): SalesOrderActions {
    const { status } = target
    const canDecide = has(HQ_MANAGERS, user.role) && status === 'REQUESTED'
    // 다른 지점 주문은 서버가 404라 오지 않지만 규칙은 그대로 적어 둠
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

// 상세 모달에서 보내는 처리와 화면이 따로 있는 처리(출고, 도착). 결과 확인과 토스트가 같이 씀
export type DetailAction = 'approve' | 'reject' | 'cancel'
export type OrderAction = DetailAction | 'ship' | 'arrive'
// 뒤에 조사를 바로 붙이지 않는 자리에만 씀
export const ACTION_LABEL: Record<OrderAction, string> = {
    approve: '승인',
    reject: '거절',
    cancel: '취소',
    ship: '출고',
    arrive: '도착 확인',
}

// 처리 전 상태. 서버가 이 상태에서만 받음
export const ACTION_FROM_STATUS: Record<OrderAction, SalesOrderStatus> = {
    approve: 'REQUESTED',
    reject: 'REQUESTED',
    cancel: 'APPROVED',
    ship: 'APPROVED',
    arrive: 'SHIPPED',
}

// 결과 확인이 다시 받은 상태가 이 중 하나면 완료로 봄. 확인 전에 다음 단계로 넘어갔을 수 있어
// 그 뒤에만 갈 수 있는 상태도 넣음(안 넣으면 '되지 않았습니다'로 잘못 끝남)
export const ACTION_DONE_STATUSES: Record<OrderAction, readonly SalesOrderStatus[]> = {
    approve: ['APPROVED', 'SHIPPED', 'RECEIVED', 'CANCELED'],
    reject: ['REJECTED'],
    cancel: ['CANCELED'],
    ship: ['SHIPPED', 'RECEIVED'],
    arrive: ['RECEIVED'], // 도착완료 뒤로 가는 상태가 없음
}

// 출고는 본사 재고를, 도착은 지점 재고를 바꿔서 반영되면 재고 화면도 다시 받음
export const changesStock = (action: OrderAction) => action === 'ship' || action === 'arrive'

// 확인 모달로 성공했을 때와 결과 확인으로 알았을 때 같은 문구
export const actionDoneMessage = (action: OrderAction, soNumber: string) => `${soNumber} 발주 요청을 ${ACTION_LABEL[action]}했습니다.`

// 출고와 도착은 서버가 아직 처리 중일 수 있어 '되지 않았습니다'로 단정하지 않고, 같은 본문으로 다시 보내라고 알림
export function actionNotDoneMessage(action: OrderAction, soNumber: string) {
    if (action === 'ship') {
        return `${soNumber} 발주 요청이 아직 출고됨으로 바뀌지 않았습니다. 상태를 확인한 뒤 같은 출고일로 다시 시도해 주세요.`
    }
    if (action === 'arrive') {
        return `${soNumber} 발주 요청이 아직 도착완료로 바뀌지 않았습니다. 상태를 확인한 뒤 같은 수량과 도착일로 다시 시도해 주세요.`
    }
    return `${soNumber} 발주 요청이 ${ACTION_LABEL[action]}되지 않았습니다. 지금 상태를 확인한 뒤 다시 시도해 주세요.`
}

// 행 메뉴 항목. 재요청은 명세의 행 메뉴에 없어 넣지 않음
// 취소 글자는 명세대로 '취소'(상세 버튼은 '발주 취소')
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
    danger: DANGER_ROW_ACTIONS.filter((action) => actions[action]), // 되돌리기 어려운 동작: 빨간 글자, 앞에 구분선
})
