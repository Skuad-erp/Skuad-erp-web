// 라우트 가드. App이 앱 시작 재발급이 끝난 뒤에 라우터를 그려서 여기 오면 user가 이미 정해져 있음
import { matchPath, Navigate, Outlet, useLocation } from 'react-router'
import { useAuthStore } from '@/shared/auth'
import { HOME_BY_ROLE, type Role } from '@/shared/lib'
import { ForbiddenPage } from '@/pages/errors'

// 로그인 전이면 원래 주소를 state.from에 담아 /login으로. 로그아웃이면 안 담음(다음 사용자에겐 403일 수 있어서)
// PENDING은 /password/change 밖으로 못 나가고, 그 밖의 사용자는 거기 못 들어감
export function RequireAuth() {
    const user = useAuthStore((s) => s.user)
    const sessionEnd = useAuthStore((s) => s.sessionEnd)
    const location = useLocation()
    if (!user) {
        const state = sessionEnd?.reason === 'logout' ? undefined : { from: location }
        return <Navigate to="/login" replace state={state} />
    }
    // 라우터와 같은 규칙으로 비교: /PASSWORD/change/도 같은 화면이라서
    const onForcedPage = matchPath('/password/change', location.pathname) !== null
    if (user.status === 'PENDING' && !onForcedPage) {
        return <Navigate to="/password/change" replace />
    }
    if (user.status !== 'PENDING' && onForcedPage) {
        return <Navigate to={HOME_BY_ROLE[user.role]} replace />
    }
    return <Outlet />
}

// 권한 밖 주소는 주소를 그대로 두고 403(CM-01)을 그림
export function RequireRole({ roles }: { roles: readonly Role[] }) {
    const role = useAuthStore((s) => s.user?.role)
    return role && roles.includes(role) ? <Outlet /> : <ForbiddenPage />
}

// '/'는 권한별 첫 화면으로. /login은 타입상 남는 undefined용
export function HomeRedirect() {
    const role = useAuthStore((s) => s.user?.role)
    return <Navigate to={role ? HOME_BY_ROLE[role] : '/login'} replace />
}
