// 사이드바 있는 화면의 틀
import { Outlet, useNavigation } from 'react-router'
import { useIsChangingPassword, useIsLoggingOut } from '@/shared/api'
import { FullPageLoading } from '@/shared/ui'
import { Sidebar } from './Sidebar'

export function AppLayout() {
    // 로그아웃 요청 중에는 화면 전체를 inert로 잠금(실패하면 풀림)
    // 비밀번호 변경 중에도 잠금: 그사이 로그아웃되면 바뀐 비밀번호를 화면이 버려서
    const loggingOut = useIsLoggingOut()
    const changingPassword = useIsChangingPassword()
    // 다른 화면 파일을 받는 동안 이전 화면을 내림: 그사이 온 저장 응답이 사용자가 고른 이동을 덮지 않게
    // inert로만 잠그면 showModal()로 연 모달은 그대로 눌려서 내리는 쪽을 씀
    const loadingScreen = useNavigation().state === 'loading'
    return (
        // 1440보다 좁으면 줄이지 않고 가로 스크롤
        <div inert={loggingOut || changingPassword} className="flex min-h-screen min-w-360">
            <Sidebar />
            <main className="min-w-0 flex-1">{loadingScreen ? <FullPageLoading /> : <Outlet />}</main>
        </div>
    )
}
