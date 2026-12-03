// 라우트 가드 — 설계 3장. RequireAuth(로그인 · PENDING)는 로그인 · 재발급 이슈에서 추가(FullPageLoading이 필요)
import { Outlet } from 'react-router'
import { useAuthStore } from '@/shared/auth'
import type { Role } from '@/shared/lib'
import { ForbiddenPage } from '@/pages/errors'

// 권한 밖 주소를 직접 열면 주소는 그대로 두고 그 자리에 403(CM-01)을 그림
export function RequireRole({ roles }: { roles: readonly Role[] }) {
    const role = useAuthStore((s) => s.user?.role)
    return role && roles.includes(role) ? <Outlet /> : <ForbiddenPage />
}
