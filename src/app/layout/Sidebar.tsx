// 사이드바. 메뉴를 권한으로 거르고 빈 묶음은 숨김
import { Link } from 'react-router'
import { useAuthStore } from '@/shared/auth'
import { HOME_BY_ROLE, NAV_GROUPS } from '@/shared/lib'
import { NavItem } from './NavItem'
import { AccountBlock } from './AccountBlock'

export function Sidebar() {
    const role = useAuthStore((s) => s.user?.role)

    const groups = NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => role !== undefined && item.roles.includes(role)),
    })).filter((group) => group.items.length > 0)

    return (
        // 높이는 창 높이. 본문만 스크롤해서(AppLayout) 늘 제자리라 sticky가 필요 없음
        // 지금 메뉴는 창 높이 700이면 다 들어감. 창이 더 낮거나 메뉴가 늘어 넘치면 바탕 밖으로 그려지지 않게 안에서 스크롤
        <aside className="flex h-full w-55 shrink-0 flex-col overflow-y-auto border-r border-divider bg-surface-subtle">
            {/* 로그인하면 처음 열리는 화면으로. p-2는 누를 자리를 넓힘(글자 자리는 그대로) */}
            <Link
                to={role ? HOME_BY_ROLE[role] : '/'}
                aria-label="SKUad 홈으로 이동"
                className="mx-5 mt-5.5 self-start p-2 text-logo text-primary"
            >
                SKUad
            </Link>
            <nav className="mt-5.75 flex flex-col gap-4 px-3">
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
