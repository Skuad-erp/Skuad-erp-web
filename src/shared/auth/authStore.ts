import { create } from 'zustand'
import type { Role } from '@/shared/lib'
import { tokenStore } from './tokenStore'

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

// 세션이 끝난 이유 — 로그인 화면이 문구를 고르고(만료 · 정지), RequireAuth가 원래 주소를 담을지 정함(로그아웃이면 안 담음)
type SessionEnd = {
    reason: 'logout' | 'expired' | 'suspended'
    message?: string // 서버 error.message — 만료 · 정지 때만
}

// 앱 시작 로그인 확인(재발급 AU-06) 상태 — App이 이 값으로 무엇을 그릴지 정한다(웹 인증 쿠키 설계 ④).
// pending: 확인 중(로딩 화면), failed: 응답 없음이나 5xx로 로그인 여부를 모름(확인 실패 화면과 다시 시도),
// done: 정해짐(로그인됨이든 아니든, 라우터). 불 두 개(booting, bootFailed)로 두면 둘 다 참인 상태가 생길 수 있어 하나로
export type BootState = 'pending' | 'failed' | 'done'

// 전역 클라이언트 상태는 이 스토어 하나 — 로그인 사용자, 앱 시작 확인 상태, 세션이 끝난 이유만 둔다.
// 토큰은 tokenStore, 서버 데이터는 TanStack Query에 두고 여기에 복사하지 않는다. persist는 쓰지 않는다.
type AuthState = {
    user: AuthUser | null
    boot: BootState
    sessionEnd: SessionEnd | null // 로그인 중이면 null
    setUser: (user: AuthUser) => void // 로그인 · 재발급 · 비밀번호 변경 성공
    endSession: (end: SessionEnd) => void // 로그아웃 성공, 재발급 401, 정지 403, 재발급 응답이 다른 사람
    setBoot: (boot: BootState) => void // bootstrap만 부름
}

export const useAuthStore = create<AuthState>()((set) => ({
    user: null,
    boot: 'pending',
    sessionEnd: null,
    // 새 세션이 시작되면 지난번에 끝난 이유는 지운다
    setUser: (user) => set({ user, sessionEnd: null }),
    // 토큰과 사용자를 한 번에 비운다 — 따로 부르면 하나를 빠뜨릴 수 있어서.
    // 토큰을 먼저 지움: user가 비는 순간 구독자(가드 · 캐시 비우기)가 움직이는데, 그때 토큰이 남아 있으면 안 됨.
    // Refresh 쿠키는 화면이 지울 수 없어 서버 몫(로그아웃 성공 때만 지움. 재발급 401, 403은 쿠키를 그대로 둠, 12/14 명세)
    endSession: (end) => {
        tokenStore.clear()
        set({ user: null, sessionEnd: end })
    },
    setBoot: (boot) => set({ boot }),
}))
