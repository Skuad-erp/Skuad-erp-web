// 라우트 가드 — 설계 3장. App이 앱 시작 재발급이 끝난 뒤에만 라우터를 그려서, 여기 오면 user가 이미 정해져 있음
import { matchPath, Navigate, Outlet, useLocation } from 'react-router'
import { useAuthStore } from '@/shared/auth'
import { HOME_BY_ROLE, type Role } from '@/shared/lib'
import { ForbiddenPage } from '@/pages/errors'

// 로그인 전이면 /login으로 — 원래 주소를 state.from에 담아 로그인 뒤 돌려보냄.
// 로그아웃으로 끝났으면 담지 않음: 이어서 다른 권한 사용자가 로그인하면 그 주소가 403(예: 지점 사용자가 /dashboard)
// PENDING(강제 변경 대상)은 /password/change 밖으로 못 나가고, 그 밖의 사용자는 /password/change에 못 들어감(설계 2장 — PENDING만).
// 강제 변경에 성공하면 user가 ACTIVE로 바뀌어 여기서 권한별 첫 화면으로 감(AU-02 '변경 후 권한별 첫 화면')
// boot는 보지 않음 — App이 앱 시작 확인이 끝날(done) 때까지 라우터 대신 로딩 화면이나 확인 실패 화면을 그림(12/3, 12/11)
export function RequireAuth() {
    const user = useAuthStore((s) => s.user)
    const sessionEnd = useAuthStore((s) => s.sessionEnd)
    const location = useLocation()
    if (!user) {
        const state = sessionEnd?.reason === 'logout' ? undefined : { from: location }
        return <Navigate to="/login" replace state={state} />
    }
    // 문자열 비교가 아니라 라우터와 같은 규칙(대소문자 무시 · 끝 슬래시 허용)으로 — /PASSWORD/change/도 같은 화면이라서(PR #11 리뷰)
    const onForcedPage = matchPath('/password/change', location.pathname) !== null
    if (user.status === 'PENDING' && !onForcedPage) {
        return <Navigate to="/password/change" replace />
    }
    if (user.status !== 'PENDING' && onForcedPage) {
        return <Navigate to={HOME_BY_ROLE[user.role]} replace />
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
