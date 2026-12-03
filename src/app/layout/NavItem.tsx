// 사이드바 메뉴 한 줄 — 선택이면 nav-selected 바탕 · body-strong · 글자와 아이콘 primary
import { NavLink } from 'react-router'
import type { Icon } from '@tabler/icons-react'

type NavItemProps = {
    to: string
    label: string
    icon: Icon
    end?: boolean
}

export function NavItem({ to, label, icon: ItemIcon, end }: NavItemProps) {
    return (
        <NavLink
            to={to}
            end={end}
            className={({ isActive }) =>
                `flex h-10 items-center gap-3 rounded-md pr-2 pl-4 ${isActive ? 'bg-nav-selected text-body-strong text-primary' : 'text-body text-text'
                }`
            }
        >
            {({ isActive }) => (
                <>
                    {/* 평소 아이콘은 글자보다 연한 text-secondary */}
                    <ItemIcon size={16} aria-hidden className={isActive ? 'text-primary' : 'text-text-secondary'} />
                    {label}
                </>
            )}
        </NavLink>
    )
}
