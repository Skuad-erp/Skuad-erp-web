// SO-02 상세 버튼 · SO-01 · 04 행 메뉴가 같이 쓰는 '이 주문에 지금 할 수 있는 일'. 막는 건 서버이고(COM-05),
// 화면은 서버 권한과 같은 규칙을 여기 한 곳에서 읽어 버튼을 그리기만 함(백엔드 SO-04 '버튼은 서버 권한과 일치').
// 버튼은 다시 불러온 상태 + 권한으로만 그림(12/2) — 순수 함수라 상태 × 역할 표로 확인하기 쉬움
import type { SalesOrderDetail, SalesOrderStatus } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import { BRANCH, HQ, HQ_MANAGERS, type Role } from '@/shared/lib'

// 판단에 필요한 값만 — 상세(SalesOrderDetail)와 목록 줄이 서로 모양이 달라도 같은 함수를 쓰게
export type ActionTarget = {
    status: SalesOrderStatus
    branchCode: string // 요청 지점(= 수령 창고 코드)
    requesterEmployeeNumber: string // 작성자 사번 — 지점 직원은 본인 작성 건만 취소(FR-SO-11)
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
    branchCode: order.branchCode,
    requesterEmployeeNumber: order.requestedBy.employeeNumber,
})

const has = (roles: readonly Role[], role: Role) => roles.includes(role)

export function actionsFor(target: ActionTarget, user: Pick<AuthUser, 'role' | 'tenancyCode' | 'employeeNumber'>): SalesOrderActions {
    const { status } = target
    const canDecide = has(HQ_MANAGERS, user.role) && status === 'REQUESTED'
    // 지점 역할이 자기 지점 주문을 볼 때만 — 다른 지점 주문은 서버가 404라 오지 않지만, 규칙은 그대로 적어 둠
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

// 상세에서 보내는 처리 요청(승인, 거절, 취소)과 성공하면 바뀌는 상태. 처리 결과 확인(CM-08)이 다시 받은 상태와 맞춰 봄
export type DetailAction = 'approve' | 'reject' | 'cancel'
export const ACTION_TARGET_STATUS: Record<DetailAction, SalesOrderStatus> = { approve: 'APPROVED', reject: 'REJECTED', cancel: 'CANCELED' }
export const ACTION_LABEL: Record<DetailAction, string> = { approve: '승인', reject: '거절', cancel: '취소' }

// 성공 토스트(명세에 문구가 없어 웹이 정함, 12/9 SO-02 설계 결정 4). 확인 모달로 성공했을 때와 CM-08로 확인했을 때 같은 문구
export const actionDoneMessage = (action: DetailAction, soNumber: string) => `${soNumber} 발주 요청을 ${ACTION_LABEL[action]}했습니다.`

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
