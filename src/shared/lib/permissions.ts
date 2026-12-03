// 권한(Role) 상수 — 사이드바 메뉴 · 라우트 가드 · 첫 화면 이동이 같은 상수를 써서 서로 어긋나지 않게 한다.
// 근거: 설계 2 · 3장, 백엔드 로그인 결과 규칙(권한별 첫 화면)
import type { Icon } from '@tabler/icons-react'
import {
    IconBox,
    IconBuildingFactory2,
    IconBuildingWarehouse,
    IconHistory,
    IconLayoutDashboard,
    IconPackages,
    IconShoppingCart,
    IconTruckDelivery,
    IconUsers,
} from '@tabler/icons-react'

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

// 전원 — 사이드바에서 '모든 권한'을 빈칸이 아니라 명시적으로 적으려고
export const ALL_ROLES = [...HQ, ...BRANCH] as const

// 권한 표시 이름 — Figma US-01 권한 열 · 계정 블록 둘째 줄
export const ROLE_LABEL: Record<Role, string> = {
    ADMIN: '시스템 관리자',
    HQ_MANAGER: '본사 매니저',
    HQ_STAFF: '본사 직원',
    BRANCH_MANAGER: '지점장',
    BRANCH_STAFF: '지점 직원',
}

// 사이드바 메뉴 — 화면 명세 '공통 레이아웃' · 설계 2장. 라우터와 같은 권한 상수를 써서 메뉴와 주소가 어긋나지 않게 함
type NavMenu = { label: string; to: string; icon: Icon; roles: readonly Role[]; end?: boolean }
type NavGroup = { title?: string; items: readonly NavMenu[] }

export const NAV_GROUPS: readonly NavGroup[] = [
    { items: [{ label: '대시보드', to: '/dashboard', icon: IconLayoutDashboard, roles: HQ }] },
    {
        title: '재고',
        items: [
            // end: /inventory/history에서 '재고 조회'까지 선택되지 않게
            { label: '재고 조회', to: '/inventory', icon: IconPackages, roles: ALL_ROLES, end: true },
            { label: '재고 이력', to: '/inventory/history', icon: IconHistory, roles: ALL_ROLES },
        ],
    },
    {
        title: '주문',
        items: [
            { label: '구매 주문', to: '/purchase-orders', icon: IconShoppingCart, roles: HQ },
            { label: '발주 요청', to: '/sales-orders', icon: IconTruckDelivery, roles: ALL_ROLES },
        ],
    },
    {
        title: '기준 정보',
        items: [
            { label: '부품', to: '/items', icon: IconBox, roles: ALL_ROLES },
            { label: '창고', to: '/warehouses', icon: IconBuildingWarehouse, roles: HQ },
            { label: '공급사', to: '/vendors', icon: IconBuildingFactory2, roles: HQ_MANAGERS },
        ],
    },
    { title: '관리', items: [{ label: '사용자', to: '/users', icon: IconUsers, roles: ADMIN_ONLY }] },
]
