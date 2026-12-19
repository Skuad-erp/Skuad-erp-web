// 서버 데이터 캐시 설정
import { QueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'

export const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            staleTime: 30_000,
            // 조회는 1번만 재시도. 4xx는 다시 보내도 결과가 같아 재시도 안 함
            retry: (failureCount, error) => {
                if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false
                return failureCount < 1
            },
            // 조회 403은 라우트 errorElement로 던져 CM-01을 그림
            // 정지, 비밀번호 변경 필요는 인터셉터가 화면을 옮기므로 안 던짐(CM-01이 잠깐 보였다 넘어가서)
            throwOnError: (error) =>
                error instanceof ApiError &&
                error.status === 403 &&
                error.code !== 'AUTH_ACCOUNT_SUSPENDED' &&
                error.code !== 'AUTH_PASSWORD_CHANGE_REQUIRED',
        },
        // 처리 요청은 자동 재시도 없음. 결과를 모르면 CM-08로
        // 오프라인이면 연결될 때까지 미루지 않고 바로 실패. 미뤘다 나가면 결과를 보여 줄 화면 없이 처리될 수 있어서
        mutations: { retry: false, networkMode: 'always' },
    },
})
// 사용자가 없어지거나 바뀌면 캐시를 비움. 안 비우면 다음 사용자에게 이전 사용자의 데이터가 먼저 보임
useAuthStore.subscribe((state, prev) => {
    if (prev.user && prev.user.employeeNumber !== state.user?.employeeNumber) queryClient.clear()
})
