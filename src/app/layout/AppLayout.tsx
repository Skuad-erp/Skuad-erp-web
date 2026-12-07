// 사이드바 있는 화면의 틀 — 왼쪽 사이드바, 오른쪽에 주소에 맞는 화면(Outlet)
import { Outlet } from 'react-router'
import { useIsChangingPassword, useIsLoggingOut } from '@/shared/api'
import { Sidebar } from './Sidebar'

export function AppLayout() {
    // 로그아웃 요청 중에는 사이드바 · 화면 전체를 잠금(inert — 누르기 · 키보드 · 포커스 모두 막힘).
    // AU-03 '중복 클릭과 새 업무 요청을 막고'. 실패하면 풀림 — 토스트는 이 밖(ToastProvider)이라 '다시 시도'는 눌림.
    // 비밀번호 변경(자율 모드 /me/password) 중에도 잠금 — 그사이 로그아웃되면 바뀐 비밀번호를 화면이 버려서(PR #11 리뷰 2차)
    const loggingOut = useIsLoggingOut()
    const changingPassword = useIsChangingPassword()
    return (
        <div inert={loggingOut || changingPassword} className="flex min-h-screen">
            <Sidebar />
            <main className="min-w-0 flex-1">
                <Outlet />
            </main>
        </div>
    )
}
