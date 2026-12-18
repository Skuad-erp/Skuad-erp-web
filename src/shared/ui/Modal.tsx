// 공통 모달 틀(머리, 본문, 아래 버튼 줄)
// dialog의 showModal을 씀. 뒤 화면을 막고, 닫으면 연 버튼으로 포커스가 돌아감
import { IconX } from '@tabler/icons-react'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'

type ModalProps = {
    open: boolean
    onClose: () => void // 실제로 닫는 건 쓰는 쪽이 open을 false로
    title: string
    children: ReactNode
    footer?: ReactNode // 오른쪽 정렬 버튼 줄
    size?: 'sm' | 'md' // sm은 확인 모달, md는 폼 모달
    dismissible?: boolean // false면 닫기와 Esc를 무시(처리 중에 닫히지 않게)
    initialFocusRef?: RefObject<HTMLElement | null> // 열 때 포커스를 둘 곳. 없으면 브라우저 기본
    role?: 'dialog' | 'alertdialog' // 확인 모달은 alertdialog(되묻는 창)
    describedBy?: string // 본문 설명 id(화면 읽기 프로그램이 제목 다음에 읽음)
}

const SIZE = { sm: 'w-120', md: 'w-130' } // 480, 520px

export function Modal({
    open,
    onClose,
    title,
    children,
    footer,
    size = 'md',
    dismissible = true,
    initialFocusRef,
    role = 'dialog',
    describedBy,
}: ModalProps) {
    const ref = useRef<HTMLDialogElement>(null)
    const titleId = useId()
    // 브라우저가 스스로 닫았을 때 effect를 다시 돌리는 값. 부모 open이 그대로면 다시 그릴 계기가 없어서
    const [nativeClosed, setNativeClosed] = useState(0)

    // showModal은 DOM이 붙은 뒤에만 부를 수 있어 effect에서 맞춤
    useEffect(() => {
        const dialog = ref.current
        if (!dialog) return
        if (open && !dialog.open) {
            dialog.showModal()
            initialFocusRef?.current?.focus()
        } else if (!open && dialog.open) {
            dialog.close()
        }
    }, [open, initialFocusRef, nativeClosed])

    return (
        <dialog
            ref={ref}
            role={role === 'alertdialog' ? 'alertdialog' : undefined}
            aria-labelledby={titleId}
            aria-describedby={describedBy}
            // Esc: 브라우저가 닫지 않게 막고 닫을지는 쓰는 쪽이 정함
            onCancel={(e) => {
                e.preventDefault()
                if (dismissible) onClose()
            }}
            // 크롬은 Esc를 거듭 누르면 cancel 없이 닫음. 부모에게 알리고 effect가 open 값에 다시 맞춤
            // 그사이 다시 열렸으면 이전 닫힘의 늦은 알림이라 무시
            onClose={() => {
                if (ref.current?.open) return
                if (open && dismissible) onClose()
                setNativeClosed((n) => n + 1)
            }}
            className={`m-auto max-h-[calc(100dvh-4rem)] flex-col rounded-md bg-white text-text backdrop:bg-text/45 open:flex ${SIZE[size]}`}
        >
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-divider px-6 pt-6 pb-5">
                <h2 id={titleId} className="text-heading">
                    {title}
                </h2>
                <button
                    type="button"
                    aria-label="닫기"
                    aria-disabled={!dismissible || undefined}
                    onClick={() => dismissible && onClose()}
                    className={`-m-1 rounded p-1 ${dismissible ? 'cursor-pointer text-text-secondary' : 'cursor-default text-divider'}`}
                >
                    <IconX size={20} stroke={1.6} aria-hidden />
                </button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto px-6 pt-4.5 pb-6">{children}</div>
            {footer && <footer className="flex shrink-0 justify-end gap-2 border-t border-divider px-6 pt-5 pb-6">{footer}</footer>}
        </dialog>
    )
}
