// 사이드바 있는 화면의 틀 — 왼쪽 사이드바, 오른쪽에 주소에 맞는 화면(Outlet)
import { Outlet, useNavigation } from 'react-router'
import { useIsChangingPassword, useIsLoggingOut } from '@/shared/api'
import { Sidebar } from './Sidebar'

export function AppLayout() {
    // 로그아웃 요청 중에는 사이드바 · 화면 전체를 잠금(inert — 누르기 · 키보드 · 포커스 모두 막힘).
    // AU-03 '중복 클릭과 새 업무 요청을 막고'. 실패하면 풀림 — 토스트는 이 밖(ToastProvider)이라 '다시 시도'는 눌림.
    // 비밀번호 변경(자율 모드 /me/password) 중에도 잠금 — 그사이 로그아웃되면 바뀐 비밀번호를 화면이 버려서(PR #11 리뷰 2차)
    const loggingOut = useIsLoggingOut()
    const changingPassword = useIsChangingPassword()
    // 다른 화면의 파일을 받는 동안(#120 화면별 lazy)은 본문만 잠금. 받을 때까지 이전 화면이 그대로라, 그사이 양식을 제출하면
    // 받은 뒤 화면이 바뀌며 결과 처리(성공 뒤 이동, 실패 안내, 결과 확인)가 사라져서(PR #121 리뷰). 사이드바는 그대로 눌려 다른
    // 메뉴로 바꿀 수 있음. 한 번 받은 화면 안의 주소 변경(검색어, 필터, 페이지)은 받을 것이 없어 'loading'이 되지 않음
    const loadingScreen = useNavigation().state === 'loading'
    return (
        <div inert={loggingOut || changingPassword} className="flex min-h-screen">
            <Sidebar />
            <main inert={loadingScreen} className="min-w-0 flex-1">
                <Outlet />
            </main>
        </div>
    )
}
