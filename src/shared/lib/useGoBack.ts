import { useLocation, useNavigate } from 'react-router'

// 앱이 쌓은 이전 기록이 있는지. React Router가 history.state에 적는 idx를 봄(내부 값)
const hasAppHistory = () => {
    const idx = (window.history.state as { idx?: unknown } | null)?.idx
    return typeof idx === 'number' && idx > 0
}

// 앱 안 이전 기록이 있으면 뒤로(목록 조건 유지), 없으면 fallback으로
// location.key는 새 탭에서 replace로 들어와도 생겨서 못 씀
export function useGoBack(fallback: string) {
    const navigate = useNavigate()
    return () => {
        if (hasAppHistory()) navigate(-1)
        else navigate(fallback)
    }
}

// 처리 화면에서 주문 상세로 돌아가기. 상세에서 왔으면 뒤로(상세가 기록에 두 번 쌓이지 않게),
// 그 밖에는 상세로 바꿔 엶(처리 화면이 기록에 남지 않게)
export function useReturnToDetail(detailPath: string) {
    const navigate = useNavigate()
    const fromDetail = (useLocation().state as { from?: unknown } | null)?.from === 'detail'
    return () => {
        if (fromDetail && hasAppHistory()) navigate(-1)
        else navigate(detailPath, { replace: true })
    }
}
