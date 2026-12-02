import { create } from 'zustand'
import type { Role } from '@/shared/lib'

// 로그인 · 재발급 · 비밀번호 변경 응답(인증 결과)의 user — User/Auth 상세 명세 '인증 결과의 data'
export type AuthUser = {
    employeeNumber: string // 사번
    name: string // 이름
    role: Role // 권한 5종
    tenancyType: 'HQ' | 'BRANCH' // 소속 유형(권한에서 계산됨)
    tenancyCode: string // 소속 코드 — HQ, WH-BR-001 (이름은 소속 목록 API로 바꿔 표시)
    status: 'PENDING' | 'ACTIVE' // 인증 결과에는 이 둘만 옴(정지 계정은 로그인 자체가 403)
    passwordChangeRequired: boolean // 강제 비밀번호 변경 의무
}

// 전역 클라이언트 상태는 이 스토어 하나 — 로그인 사용자와 '앱 시작 재발급 중' 여부만 둔다.
// 토큰은 tokenStore, 서버 데이터는 TanStack Query에 두고 여기에 복사하지 않는다. persist는 쓰지 않는다.
type AuthState = {
    user: AuthUser | null
    booting: boolean // 앱 시작 재발급 중 — true인 동안 가드가 로딩 화면을 보여 준다
    setUser: (user: AuthUser | null) => void
    finishBoot: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
    user: null,
    booting: true,
    setUser: (user) => set({ user }),
    finishBoot: () => set({ booting: false }),
}))
