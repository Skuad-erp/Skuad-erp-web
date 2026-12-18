import { create } from 'zustand'
import type { Role } from '@/shared/lib'
import { tokenStore } from './tokenStore'

// 로그인, 재발급, 비밀번호 변경 응답의 user
export type AuthUser = {
    employeeNumber: string // 사번
    name: string // 이름
    role: Role // 권한 5종
    tenancyType: 'HQ' | 'BRANCH' // 소속 유형(권한에서 계산됨)
    tenancyCode: string // 소속 코드(이름은 소속 목록 API로 바꿔 표시)
    status: 'PENDING' | 'ACTIVE' // 인증 결과에는 이 둘만 옴(정지 계정은 로그인 자체가 403)
    passwordChangeRequired: boolean // 강제 비밀번호 변경 의무
    // TODO: 서버가 로그인, 재발급 응답에 직급을 넣으면 선택 칸을 뗌
    position?: string | null // 직급, 없으면 null
}

// 세션이 끝난 이유. 로그인 화면 문구와 원래 주소를 담을지(로그아웃이면 안 담음)를 정함
type SessionEnd = {
    reason: 'logout' | 'expired' | 'suspended'
    message?: string // 서버 error.message(만료, 정지 때만)
}

// 앱 시작 로그인 확인 상태. failed는 응답 없음이나 5xx라 로그인 여부를 모를 때
// 불 두 개로 두면 둘 다 참인 상태가 생길 수 있어 하나로 둠
export type BootState = 'pending' | 'failed' | 'done'

// 전역 클라이언트 상태는 이 스토어 하나. 토큰과 서버 데이터는 여기 두지 않음
type AuthState = {
    user: AuthUser | null
    boot: BootState
    sessionEnd: SessionEnd | null // 로그인 중이면 null
    setUser: (user: AuthUser) => void // 로그인, 재발급, 비밀번호 변경 성공
    endSession: (end: SessionEnd) => void // 로그아웃 성공, 재발급 401, 정지 403, 재발급 응답이 다른 사람
    setBoot: (boot: BootState) => void // bootstrap만 부름
}

export const useAuthStore = create<AuthState>()((set) => ({
    user: null,
    boot: 'pending',
    sessionEnd: null,
    // 새 세션이 시작되면 지난번에 끝난 이유는 지운다
    setUser: (user) => set({ user, sessionEnd: null }),
    // 토큰과 사용자를 한 번에 비움. user가 비는 순간 가드가 움직이니 토큰을 먼저 지움
    endSession: (end) => {
        tokenStore.clear()
        set({ user: null, sessionEnd: end })
    },
    setBoot: (boot) => set({ boot }),
}))
