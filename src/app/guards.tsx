// 라우트 가드 — 설계 3장. 앱 시작 재발급(booting · FullPageLoading)은 PR 2(새로고침 유지)에서 RequireAuth에 추가
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuthStore } from '@/shared/auth'
import { HOME_BY_ROLE, type Role } from '@/shared/lib'
import { ForbiddenPage } from '@/pages/errors'

// 로그인 전이면 /login으로 — 원래 주소를 state.from에 담아 로그인 뒤 돌려보냄.
// PENDING(강제 변경 대상)은 /password/change 밖으로 못 나감.
// booting은 아직 보지 않음 — finishBoot를 부르는 재발급이 PR 2라 지금 보면 모든 화면이 로딩에서 멈춤
export function RequireAuth() {
    const user = useAuthStore((s) => s.user)
    const location = useLocation()
    if (!user) return <Navigate to="/login" replace state={{ from: location }} />
    if (user.status === 'PENDING' && location.pathname !== '/password/change') {
        return <Navigate to="/password/change" replace />
    }
    return <Outlet />
}

// 권한 밖 주소를 직접 열면 주소는 그대로 두고 그 자리에 403(CM-01)을 그림
export function RequireRole({ roles }: { roles: readonly Role[] }) {
    const role = useAuthStore((s) => s.user?.role)
    return role && roles.includes(role) ? <Outlet /> : <ForbiddenPage />
}

// '/' — 권한별 첫 화면으로(HOME_BY_ROLE). RequireAuth 안이라 role이 늘 있지만 타입상 undefined가 남아 /login을 둠
export function HomeRedirect() {
    const role = useAuthStore((s) => s.user?.role)
    return <Navigate to={role ? HOME_BY_ROLE[role] : '/login'} replace />
}
