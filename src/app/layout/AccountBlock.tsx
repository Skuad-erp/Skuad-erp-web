// 계정 블록 — 누르면 MY-01. /me · /me/password에서 선택 바탕. 아래 줄은 로그아웃(AU-03)
import { NavLink } from 'react-router'
import { IconLogout } from '@tabler/icons-react'
import { useLogout } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { ROLE_LABEL } from '@/shared/lib'
import { TenancyChip, useToast } from '@/shared/ui'

// AU-03 문구 — 화면 명세 · Figma 메모의 짧은 문구 대신 백엔드 명세로 통일(12/3)
const LOGOUT_FAILED = '로그아웃하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.'

export function AccountBlock() {
    const user = useAuthStore((s) => s.user)
    const logout = useLogout()
    const showToast = useToast() // 훅이라 아래 if (!user) return보다 위에
    if (!user) return null

    const requestLogout = () => {
        logout.mutate(undefined, {
            onError: () => {
                // 재발급까지 실패해 세션이 이미 끝났으면(만료 · 정지) 로그인 화면이 이유를 안내 — 토스트 없음.
                // getState: 이 콜백은 응답이 온 뒤 실행되므로, 렌더 때 읽은 user가 아니라 지금 값을 봐야 함
                if (!useAuthStore.getState().user) return
                // 로그인이 남아 있음(응답 없음 · 시간 초과 · 5xx 등) — 인증 정보는 그대로, 실패 안내 + 다시 시도
                showToast({ message: LOGOUT_FAILED, action: { label: '다시 시도', onClick: requestLogout } })
            },
        })
    }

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
            {/* 요청 중 잠금은 AppLayout의 inert가 이 버튼까지 같이 함 — disabled를 따로 두지 않음 */}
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
