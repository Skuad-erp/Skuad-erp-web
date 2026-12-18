// 사이드바 아래 계정 블록. 누르면 MY-01, 아래 줄은 로그아웃(AU-03)
import { NavLink } from 'react-router'
import { IconLogout } from '@tabler/icons-react'
import { useLogoutAction } from '@/features/logout'
import { useTenancies } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { ROLE_LABEL } from '@/shared/lib'
import { TenancyChip } from '@/shared/ui'

export function AccountBlock() {
    const user = useAuthStore((s) => s.user)
    const requestLogout = useLogoutAction()
    const tenancies = useTenancies({ includeInactive: true }).data
    if (!user) return null

    // 지점 이름을 못 받으면 코드로 보임
    const tenancyLabel =
        user.tenancyType === 'HQ' ? '본사' : (tenancies?.find((t) => t.code === user.tenancyCode)?.name ?? user.tenancyCode)

    return (
        <div className="mt-auto border-t border-divider px-3 pt-1.75 pb-2">
            <NavLink
                to="/me"
                className={({ isActive }) =>
                    `flex h-14 items-center gap-2 rounded-md py-2 pr-2.5 pl-2 ${isActive ? 'bg-nav-selected' : ''}`
                }
            >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-status text-white">
                    {user.name.charAt(0)}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                        {/* 폭이 모자라면 칩부터 말줄임. 사용자 이름은 줄 폭의 70%까지 */}
                        <span className="max-w-[70%] shrink-0 truncate text-status text-text">{user.name}</span>
                        <TenancyChip type={user.tenancyType} label={tenancyLabel} />
                    </span>
                    <span className="mt-1 block text-caption text-text-secondary">{ROLE_LABEL[user.role]}</span>
                </span>
                <span aria-hidden className="text-status font-normal text-text-hint">›</span>
            </NavLink>
            {/* 요청 중 잠금은 AppLayout의 inert가 같이 해서 disabled를 안 둠 */}
            <button
                type="button"
                onClick={requestLogout}
                className="mt-1 flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-caption text-text-secondary"
            >
                <IconLogout size={16} aria-hidden />
                로그아웃
            </button>
        </div>
    )
}
