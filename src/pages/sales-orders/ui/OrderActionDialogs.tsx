// 처리 모달 셋 — 승인 확인, 거절 사유, 취소 확인. 상세(SO-02) 버튼과 목록 행 메뉴(SO-01, SO-04)가 같은 모달과 문구를 씀(#62 설계).
// 문구는 명세에 없어 웹이 정함(12/9 SO-02 설계 결정 4, 화면 명세 SO-02). 대상 줄은 주문 요약(번호, 지점, 품목 수, 총 금액)이라
// 목록 줄 값만으로도 그림. 셋 다 늘 그려 두고 열림만 dialog로 — 처리 뒤 다시 받은 상태로 버튼(메뉴)이 사라져도 열린 모달이
// DOM에서 빠지지 않게(빠지면 커서가 연 버튼으로 돌아가지 못함)
import { ConfirmModal } from '@/shared/ui'
import type { DetailAction } from '../model/salesOrderActions'
import { orderSummaryLine, type OrderSummary } from '../model/salesOrderDetail'
import { RejectModal } from './RejectModal'

type OrderActionDialogsProps = {
    dialog: DetailAction | null // 열린 모달, 없으면 null
    order: OrderSummary
    branchLabel: string | undefined // 요청 지점 이름(소속 목록을 못 받으면 코드, 목록 줄에 지점이 없으면 undefined)
    hasShortage: boolean // 거절 모달이 '재고 부족'을 미리 고름 — 목록은 가용 재고를 몰라 false
    rejectKey: number // 거절 모달을 열 때마다 바꿈 — 새 양식으로 시작(지난번 입력 버림)
    pending: { approve: boolean; cancel: boolean }
    onConfirm: (action: 'approve' | 'cancel') => void
    onClose: () => void
    onRejectUnknown: () => void // 거절 응답 없음, 503 — 결과 확인(CM-08) 시작
    onRejectSucceeded: (refreshFrom: number) => void // 거절 성공 — 처리 훅이 준 다시 받기 경계로 잠금을 기록
}

export function OrderActionDialogs({
    dialog,
    order,
    branchLabel,
    hasShortage,
    rejectKey,
    pending,
    onConfirm,
    onClose,
    onRejectUnknown,
    onRejectSucceeded,
}: OrderActionDialogsProps) {
    const target = orderSummaryLine(order, branchLabel)
    return (
        <>
            <ConfirmModal
                open={dialog === 'approve'}
                title="발주 요청 승인"
                target={target}
                result="승인하면 출고 대기로 바뀝니다. 재고는 출고할 때 빠집니다."
                confirmLabel="승인"
                pending={pending.approve}
                onConfirm={() => onConfirm('approve')}
                onClose={onClose}
            />
            <RejectModal
                key={rejectKey}
                open={dialog === 'reject'}
                order={order}
                branchLabel={branchLabel}
                hasShortage={hasShortage}
                onClose={onClose}
                onUnknownOutcome={onRejectUnknown}
                onSucceeded={onRejectSucceeded}
            />
            <ConfirmModal
                open={dialog === 'cancel'}
                title="발주 요청 취소"
                target={target}
                result="취소하면 되돌릴 수 없습니다. 출고 전이라 재고는 바뀌지 않습니다."
                confirmLabel="발주 취소"
                tone="danger"
                pending={pending.cancel}
                onConfirm={() => onConfirm('cancel')}
                onClose={onClose}
            />
        </>
    )
}
