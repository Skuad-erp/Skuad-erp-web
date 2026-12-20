// 사이드바 있는 화면의 틀
import { useLayoutEffect, useRef } from 'react'
import { Outlet, useLocation, useNavigation } from 'react-router'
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
    // 본문 스크롤은 창 스크롤과 달리 화면을 옮겨도 위치가 그대로 남음. 다른 화면으로 가면 맨 위부터
    const { pathname } = useLocation()
    const mainRef = useRef<HTMLElement>(null)
    useLayoutEffect(() => {
        mainRef.current?.scrollTo(0, 0)
    }, [pathname])
    return (
        // 1440보다 좁으면 줄이지 않고 가로 스크롤
        // 세로 스크롤은 본문(main) 안에서만(12/21). 페이지 전체가 세로로 스크롤되면 Windows 스크롤 막대(15px)만큼
        // 1440 안의 자리가 줄어 가로 막대까지 같이 생겼음
        <div inert={loggingOut || changingPassword} className="flex h-screen min-w-360">
            <Sidebar />
            <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
                {loadingScreen ? <FullPageLoading /> : <Outlet />}
            </main>
        </div>
    )
}
