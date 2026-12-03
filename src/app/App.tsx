// 앱 전체 공급자 — 설계 9장. ToastProvider는 공통 UI 이슈에서 추가
import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { RouterProvider } from 'react-router/dom'
import { queryClient } from './queryClient'
import { router } from './router'

export function App() {
    return (
        <QueryClientProvider client={queryClient}>
            <RouterProvider router={router} />
            {/* 개발 때만 들어감 — 운영 빌드에서는 패키지가 스스로 빠짐 */}
            <ReactQueryDevtools />
        </QueryClientProvider>
    )
}
