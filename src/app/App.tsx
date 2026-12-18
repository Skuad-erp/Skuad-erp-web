// 앱 전체 공급자
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { RouterProvider } from 'react-router/dom'
import { useAuthStore } from '@/shared/auth'
import { FullPageLoading, ToastProvider } from '@/shared/ui'
import { BootCheckFailed } from './BootCheckFailed'
import { queryClient } from './queryClient'
import { router } from './router'

export function App() {
    // 앱 시작 재발급이 끝날 때까지 라우터를 안 그림(로그인 폼이 잠깐 보였다 넘어가지 않게)
    // 확인 실패(응답 없음, 5xx)면 로그인 화면 대신 확인 실패 화면: 쿠키가 살아 있을 수 있어서
    const boot = useAuthStore((s) => s.boot)
    return (
        <QueryClientProvider client={queryClient}>
            {/* 라우터 바깥이라 화면을 옮겨도 토스트가 남음 */}
            <ToastProvider>
                {boot === 'pending' ? (
                    <FullPageLoading />
                ) : boot === 'failed' ? (
                    <BootCheckFailed />
                ) : (
                    <RouterProvider router={router} />
                )}
            </ToastProvider>
            {/* 운영 빌드에서는 스스로 빠짐 */}
            <ReactQueryDevtools />
        </QueryClientProvider>
    )
}
