import { useAuthStore } from '@/shared/auth'

// 오류 화면의 홈 이동. 본사는 대시보드, 지점은 재고 조회, 로그인 전이면 로그인 화면
// label을 따로 둔 건 '{name}로 이동'으로 만들면 '로그인 화면로'가 돼서
export function useHomeLink() {
    const tenancyType = useAuthStore((s) => s.user?.tenancyType)
    if (!tenancyType) return { to: '/login', name: '로그인 화면', label: '로그인 화면으로 이동' }
    return tenancyType === 'HQ'
        ? { to: '/dashboard', name: '대시보드', label: '대시보드로 이동' }
        : { to: '/inventory', name: '재고 조회', label: '재고 조회로 이동' }
}
