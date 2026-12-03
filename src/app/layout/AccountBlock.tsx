// 계정 블록 — 누르면 MY-01. /me · /me/password에서 선택 바탕. 로그아웃 동작은 마이페이지 · 로그아웃 이슈에서
import { NavLink } from 'react-router'
import { IconLogout } from '@tabler/icons-react'
import { useAuthStore } from '@/shared/auth'
import { ROLE_LABEL } from '@/shared/lib'
import { TenancyChip } from '@/shared/ui'

export function AccountBlock() {
    const user = useAuthStore((s) => s.user)
    if (!user) return null

    // 지점 이름은 소속 목록 API(TN-API-01) 응답 필드가 확정되면 바꿈 — 그때까지 코드 표시(백엔드 확인 대기)
    const tenancyLabel = user.tenancyType === 'HQ' ? '본사' : user.tenancyCode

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
                        {/* 칩이 ›에 닿으면 이름을 말줄임(화면 명세) */}
                        <span className="min-w-0 truncate text-status text-text">{user.name}</span>
                        <TenancyChip type={user.tenancyType} label={tenancyLabel} />
                    </span>
                    <span className="mt-1 block text-caption text-text-secondary">{ROLE_LABEL[user.role]}</span>
                </span>
                {/* Figma는 16px Regular 글자 '›' — 16px 토큰(status)에 굵기만 보통으로 */}
                <span aria-hidden className="text-status font-normal text-text-hint">›</span>
            </NavLink>
            {/* 화면만 — 서버 로그아웃 · 토큰 삭제는 마이페이지 · 로그아웃 이슈 */}
            <button
                type="button"
                className="mt-1 flex h-7 w-full items-center gap-1.5 rounded-md px-2 text-caption text-text-secondary"
            >
                <IconLogout size={16} aria-hidden />
                로그아웃
            </button>
        </div>
    )
}
