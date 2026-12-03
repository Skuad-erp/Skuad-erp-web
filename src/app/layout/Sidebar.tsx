// 사이드바 — 메뉴 배열을 권한으로 거르고, 남은 메뉴가 없는 묶음은 숨김(화면 명세 '공통 레이아웃')
import { useAuthStore } from '@/shared/auth'
import { NAV_GROUPS } from '@/shared/lib'
import { NavItem } from './NavItem'
import { AccountBlock } from './AccountBlock'

export function Sidebar() {
    const role = useAuthStore((s) => s.user?.role)

    const groups = NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => role !== undefined && item.roles.includes(role)),
    })).filter((group) => group.items.length > 0)

    return (
        <aside className="sticky top-0 flex h-screen w-55 shrink-0 flex-col border-r border-divider bg-surface-subtle">
            <p className="px-7 pt-7.5 text-logo text-primary">SKUad</p>
            <nav className="mt-7.75 flex flex-col gap-4 px-3">
                {groups.map((group) => (
                    <div key={group.items[0].to}>
                        {group.title && <p className="pb-1 pl-4 text-label text-text-hint">{group.title}</p>}
                        {group.items.map((item) => (
                            <NavItem key={item.to} to={item.to} label={item.label} icon={item.icon} end={item.end} />
                        ))}
                    </div>
                ))}
            </nav>
            <AccountBlock />
        </aside>
    )
}
