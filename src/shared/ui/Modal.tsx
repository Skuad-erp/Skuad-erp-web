// 공통 모달 틀 — Figma 폼 모달(IV-02 · PO-05 520폭)과 ConfirmModal(480폭)의 같은 뼈대: 머리(제목 · 닫기) · 본문 · 아래 버튼 줄.
// 내용 · 버튼은 쓰는 쪽이 채움(DetailPanel과 같은 나눔). 브라우저 기본 <dialog>의 showModal()을 씀 —
// 뒤 화면을 막고(inert) · Esc를 받고 · 최상위 층(top layer)이라 z-index 경쟁이 없고 · 닫으면 연 버튼으로 커서가 돌아감
import { IconX } from '@tabler/icons-react'
import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'

type ModalProps = {
    open: boolean
    onClose: () => void // 닫기 · Esc · [돌아가기] — 실제로 닫는 건 쓰는 쪽이 open을 false로
    title: string
    children: ReactNode
    footer?: ReactNode // 오른쪽 정렬 버튼 줄
    size?: 'sm' | 'md' // sm 480(ConfirmModal) · md 520(폼 모달)
    dismissible?: boolean // false면 닫기 · Esc를 무시 — 처리 요청 중(결과를 보기 전에 닫히지 않게)
    initialFocusRef?: RefObject<HTMLElement | null> // 열 때 커서를 둘 곳. 없으면 브라우저 기본(첫 번째 누를 수 있는 것 = 닫기)
    role?: 'dialog' | 'alertdialog' // 확인 모달은 alertdialog(되묻는 창)
    describedBy?: string // 본문 안 설명의 id — 화면 읽기 프로그램이 제목 다음에 읽음
}

const SIZE = { sm: 'w-120', md: 'w-130' } // 480 · 520px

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
    // 브라우저가 스스로 닫았을 때 아래 effect를 다시 돌리는 값 — 부모가 open을 그대로 두면(닫기를 받지 않음 · 처리 중)
    // 다시 그릴 계기가 없어 모달이 닫힌 채 남음(PR #38 리뷰)
    const [nativeClosed, setNativeClosed] = useState(0)

    // open prop ↔ <dialog> 상태. showModal은 DOM이 붙은 뒤에만 부를 수 있어 effect에서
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
            // Esc — 브라우저가 스스로 닫지 않게 막고, 닫을지는 쓰는 쪽이 정함(open prop이 원본)
            onCancel={(e) => {
                e.preventDefault()
                if (dismissible) onClose()
            }}
            // 브라우저가 막지 못하고 닫은 경우(크롬은 사용자 동작 없이 Esc를 다시 누르면 cancel을 건너뛰고 바로 닫음).
            // 닫기 요청(onClose)과 화면 상태 맞추기를 나눔: 닫을 수 있으면 부모에게 알리기만 하고, 다시 그린 뒤 effect가
            // 최신 open에 맞춤 — 부모가 false로 바꾸면 닫힌 채, 그대로 true면(받지 않음 · 처리 중) 다시 엶.
            // open이 이미 false면 이 컴포넌트가 닫은 것이라 알리지 않음.
            // close 이벤트는 나중에 따로 도착함 — 그사이 부모가 다시 열었으면(지금 열려 있음) 이전 닫힘의 늦은 알림이라
            // 새로 연 모달의 닫기 요청으로 보지 않음(PR #38 리뷰 2차)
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
