// 확인 모달. 되돌릴 수 없는 동작(취소, 정지, 비활성 등)만 빨간 버튼(tone danger)
import { useId, useRef } from 'react'
import { Button } from './Button'
import { Modal } from './Modal'

type ConfirmModalProps = {
    open: boolean
    title: string // 예: '구매 주문 취소'
    target: string // 첫 줄: 무엇을
    result: string // 둘째 줄: 누르면 어떻게 되는지
    confirmLabel: string // 실행 버튼 글자(예: '주문 취소')
    tone?: 'primary' | 'danger'
    pending?: boolean // 처리 중이면 닫기, Esc, 돌아가기를 무시
    onConfirm: () => void
    onClose: () => void
}

export function ConfirmModal({ open, title, target, result, confirmLabel, tone = 'primary', pending = false, onConfirm, onClose }: ConfirmModalProps) {
    const bodyId = useId()
    // 열면 포커스는 돌아가기에(Enter를 잘못 눌러도 실행되지 않게)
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
                    {/* disabled 대신 aria-disabled(잠겨도 포커스가 body로 빠지지 않게) */}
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
