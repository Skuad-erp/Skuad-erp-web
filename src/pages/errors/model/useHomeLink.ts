import { useAuthStore } from '@/shared/auth'

// CM-01 · 02 버튼이 갈 곳 — 본사(ADMIN 포함)는 대시보드, 지점은 재고 조회(12/3 결정)
// 로그인 정보가 없으면 지점 쪽 — /inventory는 모든 권한이 열 수 있어 다시 403이 나지 않음
export function useHomeLink() {
    const isHq = useAuthStore((s) => s.user?.tenancyType === 'HQ')
    return isHq ? { to: '/dashboard', name: '대시보드' } : { to: '/inventory', name: '재고 조회' }
}
