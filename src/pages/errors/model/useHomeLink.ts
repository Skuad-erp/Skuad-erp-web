import { useAuthStore } from '@/shared/auth'

// CM-01, CM-02, 500 화면의 홈 이동. 본사(ADMIN 포함)는 대시보드, 지점은 재고 조회(12/3 결정).
// 로그인 전이면 로그인 화면(#120 G1): 바깥 오류 경계가 로그인 화면에서 난 오류도 받아서. CM-01, CM-02는 RequireAuth 안이라
// 늘 로그인 뒤에 그려짐.
// label은 버튼 글자: '{name}로 이동'으로 만들면 '로그인 화면'이 '화면로'가 돼서 따로 둠. name은 404 설명('대시보드에서')에 씀
export function useHomeLink() {
    const tenancyType = useAuthStore((s) => s.user?.tenancyType)
    if (!tenancyType) return { to: '/login', name: '로그인 화면', label: '로그인 화면으로 이동' }
    return tenancyType === 'HQ'
        ? { to: '/dashboard', name: '대시보드', label: '대시보드로 이동' }
        : { to: '/inventory', name: '재고 조회', label: '재고 조회로 이동' }
}
