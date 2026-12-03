// 권한(Role) 상수 — 사이드바 메뉴 · 라우트 가드 · 첫 화면 이동이 같은 상수를 써서 서로 어긋나지 않게 한다.
// 근거: 설계 2 · 3장, 백엔드 로그인 결과 규칙(권한별 첫 화면)

// 본사 권한 묶음
export const HQ = ['ADMIN', 'HQ_MANAGER', 'HQ_STAFF'] as const

// 지점 권한 묶음
export const BRANCH = ['BRANCH_MANAGER', 'BRANCH_STAFF'] as const

// 관리자 전용 — 사용자 관리(US)
export const ADMIN_ONLY = ['ADMIN'] as const

// 본사 관리 권한(ADMIN · HQ_MANAGER) — 공급사 메뉴. 승인 · 취소 · 재고 조정 · 창고 변경 버튼도 이 묶음(설계 2장)
export const HQ_MANAGERS = ['ADMIN', 'HQ_MANAGER'] as const

// 권한 5종 — 위 두 배열에서 타입을 뽑아서, 배열을 고치면 타입도 같이 바뀐다
export type Role = (typeof HQ)[number] | (typeof BRANCH)[number]

// 로그인 뒤 첫 화면 — ADMIN은 사용자 목록, 본사는 대시보드, 지점은 재고 조회
export const HOME_BY_ROLE: Record<Role, string> = {
    ADMIN: '/users',
    HQ_MANAGER: '/dashboard',
    HQ_STAFF: '/dashboard',
    BRANCH_MANAGER: '/inventory',
    BRANCH_STAFF: '/inventory',
}
