// 사이드바 있는 화면의 틀 — 왼쪽 사이드바, 오른쪽에 주소에 맞는 화면(Outlet)
import { Outlet, useNavigation } from 'react-router'
import { useIsChangingPassword, useIsLoggingOut } from '@/shared/api'
import { FullPageLoading } from '@/shared/ui'
import { Sidebar } from './Sidebar'

export function AppLayout() {
    // 로그아웃 요청 중에는 사이드바 · 화면 전체를 잠금(inert — 누르기 · 키보드 · 포커스 모두 막힘).
    // AU-03 '중복 클릭과 새 업무 요청을 막고'. 실패하면 풀림 — 토스트는 이 밖(ToastProvider)이라 '다시 시도'는 눌림.
    // 비밀번호 변경(자율 모드 /me/password) 중에도 잠금 — 그사이 로그아웃되면 바뀐 비밀번호를 화면이 버려서(PR #11 리뷰 2차)
    const loggingOut = useIsLoggingOut()
    const changingPassword = useIsChangingPassword()
    // 다른 화면의 파일을 받는 동안(#120 화면별 lazy)은 이전 화면을 내리고 본문에 '불러오는 중'만 둠(PR #121 리뷰 2차).
    // 화면의 처리 코드는 '응답 전에 화면을 나가면 내려가서 mutate 콜백이 불리지 않음'에 기댐(PO-02 저장 뒤 확정과 상세 이동,
    // SO-05 등록 뒤 상세 이동). 받는 동안 이전 화면이 남아 있으면, 그사이 온 저장 응답이 사용자가 고른 이동을 덮고 확정을 보냄.
    // inert로 잠그기만 하면 showModal()로 연 모달은 조상의 inert를 받지 않아 그대로 눌림(리뷰 1차 때의 방법).
    // 사이드바는 그대로라 다른 메뉴로 바꿀 수 있음. 한 번 받은 화면 안의 주소 변경(검색어, 필터, 페이지)은 받을 것이 없어
    // 'loading'이 되지 않아 화면이 내려가지 않음
    const loadingScreen = useNavigation().state === 'loading'
    return (
        // 창이 1440보다 좁으면 화면을 줄이지 않고 가로 스크롤. 하한이 없으면 숫자 상자나 상세 제목이 찌그러짐
        <div inert={loggingOut || changingPassword} className="flex min-h-screen min-w-360">
            <Sidebar />
            <main className="min-w-0 flex-1">{loadingScreen ? <FullPageLoading /> : <Outlet />}</main>
        </div>
    )
}
