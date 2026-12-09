// 목록 행 메뉴(⋮) — 설계 8장 RowMenu · KebabButton, Figma 행 메뉴 426:2128 · ⋮ 버튼 426:2098(열림) · 426:2103(기본).
// WAI-ARIA 메뉴 버튼: ⋮을 누르거나 Enter · Space · ↓면 첫 항목, ↑면 마지막 항목에 커서. 메뉴 안 ↑↓ · Home · End로 옮기고
// Enter · Space로 실행, Esc · 바깥 클릭 · Tab은 닫음. 닫으면 커서는 ⋮으로(바깥을 눌러 닫았으면 누른 곳 그대로).
// 펼친 목록은 브라우저 기본 popover(최상위 층) — 표 스크롤 영역(overflow) 안에 그리면 마지막 줄의 메뉴가 잘려서.
// popover는 바깥 클릭 · Esc로 닫기를 브라우저가 해 주고, ⋮(popoverTarget)를 다시 누르면 닫힘. 다른 안: body 포털 + 고정 위치
// (바깥 클릭 · Esc를 직접 만들어야 함) · 라이브러리(Radix 등 — 의존성 추가). Modal이 <dialog>를 쓴 것과 같은 판단
import { useId, useRef, useState, type KeyboardEvent, type ToggleEvent } from 'react'
import { IconDotsVertical } from '@tabler/icons-react'
import { DROPDOWN_SURFACE } from './dropdown'

export type RowMenuItem = {
    label: string
    onSelect: () => void // 화면 이동도 여기서(navigate) — shared/ui가 라우터를 알지 않게
    danger?: boolean // 되돌리기 어려운 동작(거절 · 취소) — 빨간 글자
    dividerBefore?: boolean // 앞 항목들과 나누는 줄(Figma: 승인 / 구분선 / 거절)
}

type RowMenuProps = {
    label: string // ⋮ 버튼 이름(보이지 않음) — 어느 줄의 메뉴인지, 예: 'SO-2026-0005 메뉴'
    items: readonly RowMenuItem[]
}

const MENU_WIDTH = 180 // Figma 행 메뉴 폭
const GAP = 4 // ⋮과 메뉴 사이

// 메뉴 한 줄 — Figma 높이 36 · 좌우 16. 커서가 있는 줄은 선택칸 가리킨 줄과 같은 표시(연회색 + 왼쪽 3px 막대, dropdown.ts)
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

    // 열릴 때 자리를 잡음 — ⋮ 오른쪽 끝에 맞춰 아래로(Figma), 아래 공간이 모자라면 위로. 고정 위치라 스크롤 · 창 크기가 바뀌면
    // 자리가 어긋나서 그때는 닫음(바깥 클릭과 같게 커서는 그대로)
    const onToggle = (e: ToggleEvent<HTMLDivElement>) => {
        const menu = e.currentTarget
        if (e.newState === 'closed') {
            setOpen(false)
            // Esc로 닫혔거나 커서가 메뉴 안에 있다가 사라졌으면 ⋮으로. 바깥 다른 칸을 눌렀으면 그 칸에 둠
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
        // 메뉴 안의 스크롤은 없음(항목이 몇 개뿐) — 문서 어디든 스크롤되면 닫음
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

    // ⋮에서 ↓ · ↑로 열기(Enter · Space · 클릭은 popoverTarget이 엶)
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
            // 닫고 커서를 ⋮으로 옮긴 뒤 기본 Tab에 맡김 — ⋮ 다음(Shift면 앞) 칸으로 감
            menuRef.current?.hidePopover()
            buttonRef.current?.focus()
            return
        } else return // Esc는 popover가 닫음, Enter · Space는 버튼 클릭
        e.preventDefault()
    }

    const run = (item: RowMenuItem) => {
        // 먼저 닫고 실행 — 실행이 화면을 옮기거나 모달을 열어도 메뉴가 남지 않게(토스트 동작과 같은 순서)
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
            {/* popover 기본 모양(가운데 · 테두리 · 안쪽 여백)을 지우고 자리는 onToggle에서 */}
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
                            // 마우스를 올리면 커서도 그 줄로 — 키보드와 마우스가 같은 줄을 가리키게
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
