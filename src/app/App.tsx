// 앱 전체 공급자 — 설계 9장
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { RouterProvider } from 'react-router/dom'
import { useAuthStore } from '@/shared/auth'
import { FullPageLoading, ToastProvider } from '@/shared/ui'
import { queryClient } from './queryClient'
import { router } from './router'

export function App() {
    // 앱 시작 재발급이 끝날 때까지 라우터 전체(/login 포함)를 기다림(12/3) —
    // 저장된 로그인이 있을 때 로그인 폼이 잠깐 보였다 넘어가거나, 그 사이 로그인 요청이 겹치지 않게
    const booting = useAuthStore((s) => s.booting)
    return (
        <QueryClientProvider client={queryClient}>
            {/* 라우터 바깥 — 화면을 옮겨도 토스트가 남음(예: 등록 뒤 상세로 이동, 로그인 화면에서도 씀) */}
            <ToastProvider>
                {booting ? <FullPageLoading /> : <RouterProvider router={router} />}
            </ToastProvider>
            {/* 개발 때만 들어감 — 운영 빌드에서는 패키지가 스스로 빠짐 */}
            <ReactQueryDevtools />
        </QueryClientProvider>
    )
}
