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
        // 최소 너비 1440(min-w-360, 디자인 기준 폭, 12/18 박성현): 창이 이보다 좁으면 화면을 줄이지 않고 1440 모양 그대로 가로 스크롤.
        // 본문(main)에 하한이 없으면 공통 컴포넌트가 받은 폭만큼 줄어 숫자 상자 글자가 세로로 서고, 상세 머리의 제목과 버튼이 겹치고,
        // 필터 줄이 상자 밖으로 나감. 본문 최소 1220(1440 - 사이드바 220)이라 화면마다 따로 두던 최소 너비(재고 조회 1000,
        // 발주 요청 등록 1060, 구매 등록과 수정 840, 12/16)는 모두 그 안에 들어가 여기 하나로 모음. 넘치는 쪽을 잘라 내지(overflow
        // hidden) 않는 것은 잘린 오른쪽 버튼(예: 출고 처리)에 닿을 수 없어서. 사이드바 없는 화면(로그인, 강제 비밀번호 변경, 화면 전체
        // 오류)은 가운데 카드라 이 틀 밖에 둠
        <div inert={loggingOut || changingPassword} className="flex min-h-screen min-w-360">
            <Sidebar />
            <main className="min-w-0 flex-1">{loadingScreen ? <FullPageLoading /> : <Outlet />}</main>
        </div>
    )
}
