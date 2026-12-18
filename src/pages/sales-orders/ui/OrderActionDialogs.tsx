// 승인, 거절, 취소 모달. 상세 버튼과 목록 행 메뉴가 같이 씀
// 셋 다 늘 그려 두고 열림만 바꿈. 처리 뒤 버튼이 사라져도 모달이 DOM에 남아야 커서가 연 버튼으로 돌아감
import { ConfirmModal } from '@/shared/ui'
import type { DetailAction } from '../model/salesOrderActions'
import { orderSummaryLine, type OrderSummary } from '../model/salesOrderDetail'
import { RejectModal } from './RejectModal'

type OrderActionDialogsProps = {
    dialog: DetailAction | null // 열린 모달, 없으면 null
    order: OrderSummary
    branchLabel: string // 요청 지점 이름(소속 목록을 못 받으면 코드)
    hasShortage: boolean // 목록은 가용 재고를 몰라 false
    rejectKey: number // 열 때마다 바꿔 새 양식으로 시작
    pending: { approve: boolean; cancel: boolean }
    onConfirm: (action: 'approve' | 'cancel') => void
    onClose: () => void
    onRejectUnknown: () => void // 응답 없음, 503이면 결과 확인 시작
    onRejectSucceeded: (refreshFrom: number) => void // 처리 훅이 준 다시 받기 경계로 잠금을 기록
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
