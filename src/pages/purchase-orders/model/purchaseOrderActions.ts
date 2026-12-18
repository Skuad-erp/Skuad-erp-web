// PO-03 상세 버튼과 PO-01 행 메뉴가 같이 쓰는 '이 주문에 지금 할 수 있는 일'. 막는 건 서버이고 화면은 그리기만 함
import type { PurchaseOrderStatus } from '@/shared/api'
import type { AuthUser } from '@/shared/auth'
import { HQ, HQ_MANAGERS, type Role } from '@/shared/lib'

export type PurchaseOrderActions = {
    edit: boolean // 수정(PO-02 수정 모드): 본사 세 역할 + 임시저장
    confirm: boolean // 확정: 본사 세 역할 + 임시저장
    cancel: boolean // 취소: ADMIN, HQ_MANAGER + 임시저장이나 확정(HQ_STAFF는 서버가 403)
    receive: boolean // 입고 처리(입고 모달): 본사 세 역할 + 확정
}

const has = (roles: readonly Role[], role: Role) => roles.includes(role)

// 목록 줄과 상세가 같이 쓰게 상태만 받음(구매 처리는 작성자나 소속과 상관없음)
export function actionsFor(status: PurchaseOrderStatus, user: Pick<AuthUser, 'role'>): PurchaseOrderActions {
    const hq = has(HQ, user.role)
    return {
        edit: hq && status === 'DRAFT',
        confirm: hq && status === 'DRAFT',
        cancel: has(HQ_MANAGERS, user.role) && (status === 'DRAFT' || status === 'CONFIRMED'),
        receive: hq && status === 'CONFIRMED',
    }
}

// 확인 모달로 보내는 처리(확정, 취소)와 양식 모달이 따로 있는 처리(입고)
export type DialogAction = 'confirm' | 'cancel'
export type PurchaseOrderAction = DialogAction | 'receive'

// 띠 제목, 문장, 토스트에 들어가는 이름
export const ACTION_LABEL: Record<PurchaseOrderAction, string> = {
    confirm: '확정',
    cancel: '취소',
    receive: '입고',
}

// 처리 전 상태. 422 뒤 서버가 아직 반영 전인지 가릴 때만 씀(422는 입고에만 옴).
// 취소는 두 상태에서 받아 한 값으로 못 적어서 표 모양만 맞춰 확정을 적음
export const ACTION_FROM_STATUS: Record<PurchaseOrderAction, PurchaseOrderStatus> = {
    confirm: 'DRAFT',
    cancel: 'CONFIRMED',
    receive: 'CONFIRMED',
}

// 처리가 반영됐다고 보는 상태. 확정은 결과를 모르는 사이 입고까지 됐을 수 있어 입고 완료도 넣음.
// 취소됨은 안 넣음: 임시저장에서도 바로 취소할 수 있어 취소됨만으로는 확정이 반영됐는지 모름
export const ACTION_DONE_STATUSES: Record<PurchaseOrderAction, readonly PurchaseOrderStatus[]> = {
    confirm: ['CONFIRMED', 'RECEIVED'],
    cancel: ['CANCELED'],
    receive: ['RECEIVED'], // 입고 완료 뒤로 가는 상태가 없음
}

// 재고를 바꾸는 처리(입고는 납품 창고 재고를 더함). 결과 확인으로 반영을 알면 재고 화면도 다시 받음
export const changesStock = (action: PurchaseOrderAction) => action === 'receive'

// 성공 토스트. 모달로 성공했을 때와 결과 확인으로 알았을 때 같은 문구
export function actionDoneMessage(action: PurchaseOrderAction, poNumber: string) {
    if (action === 'receive') return `${poNumber} 구매 주문을 입고했습니다. 주문 수량만큼 납품 창고 재고에 더했습니다.`
    return `${poNumber} 구매 주문을 ${ACTION_LABEL[action]}했습니다.`
}

// 결과 확인에서 반영 안 된 것으로 보일 때. 입고는 단정하지 않고 같은 입고일로 다시 보내라고 알림
export function actionNotDoneMessage(action: PurchaseOrderAction, poNumber: string) {
    if (action === 'receive') {
        return `${poNumber} 구매 주문이 아직 입고 완료로 바뀌지 않았습니다. 상태를 확인한 뒤 같은 입고일로 다시 시도해 주세요.`
    }
    return `${poNumber} 구매 주문이 ${ACTION_LABEL[action]}되지 않았습니다. 지금 상태를 확인한 뒤 다시 시도해 주세요.`
}

// 행 메뉴 항목: '상세' 아래 일반 항목, 구분선, 위험 항목 순. 수정은 명세의 행 메뉴에 없어 상세에서만
export type RowAction = PurchaseOrderAction
export const ROW_ACTION_LABEL: Record<RowAction, string> = {
    confirm: '확정',
    receive: '입고 처리',
    cancel: '취소',
}

const GENERAL_ROW_ACTIONS = ['confirm', 'receive'] as const
const DANGER_ROW_ACTIONS = ['cancel'] as const

export const rowActionsOf = (actions: PurchaseOrderActions) => ({
    general: GENERAL_ROW_ACTIONS.filter((action) => actions[action]),
    danger: DANGER_ROW_ACTIONS.filter((action) => actions[action]), // 되돌릴 수 없는 동작: 빨간 글자, 앞에 구분선
})
