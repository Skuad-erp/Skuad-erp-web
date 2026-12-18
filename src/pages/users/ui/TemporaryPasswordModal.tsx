// 임시 비밀번호를 한 번 보여 주는 모달(비밀번호 초기화, 자동 발급 추가)
// 값은 쓰는 쪽 상태에만 두고 캐시, 주소, 토스트, localStorage, console에 넣지 않음
import { Button, Modal } from '@/shared/ui'

type TemporaryPasswordModalProps = {
    open: boolean
    target: string // 누구의 비밀번호인지, 예: 'BR015 이지점'
    temporaryPassword: string
    note?: string // 덧붙일 안내 한 줄
    onClose: () => void
}

export function TemporaryPasswordModal({ open, target, temporaryPassword, note, onClose }: TemporaryPasswordModalProps) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            title="임시 비밀번호"
            size="sm"
            footer={<Button onClick={onClose}>확인</Button>}
        >
            <div className="flex flex-col gap-3">
                <p className="text-caption text-text-secondary">{target}</p>
                <p className="rounded-md bg-surface-subtle px-4 py-3 text-heading break-all text-text select-all">{temporaryPassword}</p>
                <div className="flex flex-col gap-1 text-caption text-text-secondary">
                    <p>이 창을 닫으면 다시 볼 수 없습니다. 사용자에게 전달해 주세요.</p>
                    <p>사용자는 이 비밀번호로 로그인한 뒤 새 비밀번호로 바꿔야 합니다.</p>
                    {note && <p>{note}</p>}
                </div>
            </div>
        </Modal>
    )
}
