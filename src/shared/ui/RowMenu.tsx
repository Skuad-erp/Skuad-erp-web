// 목록 행 메뉴(⋮). 키보드 동작은 WAI-ARIA 메뉴 버튼 패턴을 따름
// 브라우저 popover로 띄움(표 스크롤 영역 안에 그리면 마지막 줄 메뉴가 잘려서)
import { useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from 'react'
import { IconDotsVertical } from '@tabler/icons-react'
import { DROPDOWN_SURFACE } from './dropdown'

export type RowMenuItem = {
    label: string
    onSelect: () => void // 화면 이동도 여기서(shared/ui가 라우터를 모르게)
    danger?: boolean // 거절, 취소처럼 되돌리기 어려운 동작은 빨간 글자
    dividerBefore?: boolean // 앞 항목들과 나누는 줄
}

type RowMenuProps = {
    label: string // 버튼 이름(보이지 않음). 어느 줄의 메뉴인지 적음
    items: readonly RowMenuItem[]
}

const MENU_WIDTH = 180
const GAP = 4 // ⋮과 메뉴 사이

// 포커스가 있는 줄은 연회색과 왼쪽 막대
const ITEM =
    'relative flex h-9 w-full cursor-pointer items-center px-4 text-left text-body whitespace-nowrap outline-none ' +
    'focus:bg-surface-subtle focus:before:absolute focus:before:inset-y-0 focus:before:left-0 focus:before:w-0.75 focus:before:bg-primary'

export function RowMenu({ label, items }: RowMenuProps) {
    const [open, setOpen] = useState(false)
    const buttonRef = useRef<HTMLButtonElement>(null)
    const menuRef = useRef<HTMLDivElement>(null)
    const startAtLast = useRef(false) // ↑로 열었으면 마지막 항목부터
    const menuId = useId()

    const itemButtons = () => [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? [])]

    const close = () => {
        menuRef.current?.hidePopover()
        buttonRef.current?.focus()
    }

    // 열릴 때 ⋮ 아래(모자라면 위)에 자리를 잡음. 고정 위치라 스크롤이나 창 크기가 바뀌면 닫음
    const onToggle = (e: ToggleEvent<HTMLDivElement>) => {
        const menu = e.currentTarget
        if (e.newState === 'closed') {
            setOpen(false)
            // Esc나 메뉴 안에서 닫히면 포커스를 ⋮으로. 바깥 칸을 눌렀으면 그 칸에 둠
            if (menu.contains(document.activeElement) || document.activeElement === document.body) buttonRef.current?.focus()
            return
        }
        setOpen(true)
        const rect = buttonRef.current!.getBoundingClientRect()
        const below = rect.bottom + GAP + menu.offsetHeight <= window.innerHeight
        menu.style.left = `${Math.max(0, rect.right - MENU_WIDTH)}px`
        menu.style.top = `${below ? rect.bottom + GAP : Math.max(0, rect.top - GAP - menu.offsetHeight)}px`
        const buttons = itemButtons()
        ;(startAtLast.current ? buttons.at(-1) : buttons[0])?.focus()
        startAtLast.current = false

        const dismiss = () => menu.hidePopover()
        // 메뉴 안 스크롤은 없어서 어디든 스크롤되면 닫음
        window.addEventListener('scroll', dismiss, { capture: true, once: true })
        window.addEventListener('resize', dismiss, { once: true })
        menu.addEventListener(
            'toggle',
            () => {
                window.removeEventListener('scroll', dismiss, { capture: true })
                window.removeEventListener('resize', dismiss)
            },
            { once: true },
        )
    }

    // 화살표로 열기(Enter, Space, 클릭은 popoverTarget이 엶)
    const onButtonKeyDown = (e: KeyboardEvent) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        startAtLast.current = e.key === 'ArrowUp'
        menuRef.current?.showPopover()
    }

    const onMenuKeyDown = (e: KeyboardEvent) => {
        const buttons = itemButtons()
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
        const last = buttons.length - 1
        // 끝에서 한 번 더 누르면 반대쪽 끝으로(APG 메뉴 패턴)
        if (e.key === 'ArrowDown') buttons[index >= last ? 0 : index + 1]?.focus()
        else if (e.key === 'ArrowUp') buttons[index <= 0 ? last : index - 1]?.focus()
        else if (e.key === 'Home') buttons[0]?.focus()
        else if (e.key === 'End') buttons[last]?.focus()
        else if (e.key === 'Tab') {
            // 포커스를 ⋮으로 옮긴 뒤 기본 Tab에 맡김
            menuRef.current?.hidePopover()
            buttonRef.current?.focus()
            return
        } else return // Esc는 popover가 닫음, Enter와 Space는 버튼 클릭
        e.preventDefault()
    }

    const run = (item: RowMenuItem) => {
        // 먼저 닫고 실행. 화면을 옮기거나 모달을 열어도 메뉴가 남지 않게
        close()
        item.onSelect()
    }

    return (
        <>
            <button
                ref={buttonRef}
                type="button"
                aria-label={label}
                aria-haspopup="menu"
                aria-expanded={open}
                aria-controls={menuId}
                popoverTarget={menuId}
                onKeyDown={onButtonKeyDown}
                className={`inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-text-secondary ${
                    open ? 'bg-nav-selected' : 'hover:bg-surface-subtle'
                }`}
            >
                <IconDotsVertical size={16} aria-hidden />
            </button>
            {/* popover 기본 모양을 지우고 자리는 onToggle에서 잡음 */}
            <div
                ref={menuRef}
                id={menuId}
                popover="auto"
                role="menu"
                aria-label={label}
                onToggle={onToggle}
                onKeyDown={onMenuKeyDown}
                className={`fixed inset-auto m-0 w-45 p-0 py-1 ${DROPDOWN_SURFACE}`}
            >
                {items.map((item) => (
                    <div key={item.label}>
                        {item.dividerBefore && <div role="separator" className="my-1 h-px bg-divider" />}
                        <button
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            onClick={() => run(item)}
                            // 키보드와 마우스가 같은 줄을 가리키게
                            onPointerEnter={(e) => e.currentTarget.focus()}
                            className={`${ITEM} ${item.danger ? 'text-danger' : 'text-text'}`}
                        >
                            {item.label}
                        </button>
                    </div>
                ))}
            </div>
        </>
    )
}
