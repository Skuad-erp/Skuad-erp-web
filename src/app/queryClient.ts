// 서버 데이터 캐시 설정 — 설계 6장
import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            // 목록 · 상세는 30초 동안 새것으로 봄. 창으로 돌아오면 다시 조회(기본값 그대로)
            staleTime: 30_000,
            // 조회는 1번만 재시도. 4xx(권한 · 없음 · 잘못된 요청)는 다시 보내도 결과가 같아 재시도 안 함
            retry: (failureCount, error) => {
                if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
                return failureCount < 1
            },
        },
        // 처리 요청(승인 · 출고 등)은 자동 재시도 없음 — 결과를 모르면 CM-08 '처리 결과 확인 중'으로
        mutations: { retry: false },
    },
})
// 로그인 중이던 사용자가 없어지거나(로그아웃 · 만료 · 정지) 다른 사람으로 바뀌면 서버 데이터 캐시를 비운다(설계 4장).
// 안 비우면 같은 브라우저로 이어서 로그인한 사람에게 이전 사용자의 목록 · 상세가 먼저 보임.
// app에 두는 이유: authStore(shared)는 app의 queryClient를 import할 수 없음(레이어 규칙)
useAuthStore.subscribe((state, prev) => {
    if (prev.user && prev.user.employeeNumber !== state.user?.employeeNumber) queryClient.clear()
})
