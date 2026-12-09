// 확인 모달(CM-04) — Figma 00 웹 컴포넌트 ConfirmModal(306:1960): 480폭 · 본문은 '대상 + 결과' 2줄 · [돌아가기] + 실행 버튼.
// 되돌릴 수 없는 동작(취소 · 정지 · 비활성 등)만 빨강 채움(tone danger), 그 밖(승인 · 출고 · 제출 등)은 주 버튼
import { useId, useRef } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

type ConfirmModalProps = {
    open: boolean
    title: string // 예: '구매 주문 취소'
    target: string // 1줄 — 무엇을(예: 'PO-2026-0004 · 동방전장 · 2개 품목')
    result: string // 2줄 — 누르면 어떻게 되는지(예: '취소하면 되돌릴 수 없습니다.')
    confirmLabel: string // 실행 버튼 글자(예: '주문 취소')
    tone?: 'primary' | 'danger'
    pending?: boolean // 처리 요청 중 — 실행 버튼은 '처리 중…', 닫기 · Esc · [돌아가기]는 무시
    onConfirm: () => void
    onClose: () => void
}

export function ConfirmModal({ open, title, target, result, confirmLabel, tone = 'primary', pending = false, onConfirm, onClose }: ConfirmModalProps) {
    const bodyId = useId()
    // 열면 커서는 [돌아가기] — Enter를 잘못 눌러도 실행되지 않게(되묻는 창의 기본, WAI-ARIA alertdialog)
    const cancelRef = useRef<HTMLButtonElement>(null)
    const close = () => !pending && onClose()

    return (
        <Modal
            open={open}
            onClose={close}
            title={title}
            size="sm"
            role="alertdialog"
            describedBy={bodyId}
            dismissible={!pending}
            initialFocusRef={cancelRef}
            footer={
                <>
                    {/* disabled가 아니라 aria-disabled — 처리 중에 커서가 머물던 버튼이 잠기면 커서가 body로 빠짐 */}
                    <Button ref={cancelRef} variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                        돌아가기
                    </Button>
                    <Button variant={tone} pending={pending} onClick={onConfirm}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            <div id={bodyId} className="flex flex-col gap-1 text-caption text-text-secondary">
                <p>{target}</p>
                <p>{result}</p>
            </div>
        </Modal>
    )
}
