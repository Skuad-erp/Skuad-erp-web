import { useLocation, useNavigate } from 'react-router'

// 앱이 쌓은 이전 기록이 있는지 — React Router가 history.state에 적는 순번 idx(push면 +1, replace면 그대로). 내부 값이라 없으면 없음으로
const hasAppHistory = () => {
    const idx = (window.history.state as { idx?: unknown } | null)?.idx
    return typeof idx === 'number' && idx > 0
}

// '온 곳으로 돌아가기'. 이 탭에서 앱이 쌓은 이전 기록이 있으면 뒤로(목록의 검색, 기간, 페이지 유지), 없으면 fallback으로.
// location.key로는 못 가림: 새 탭에서 SO-05 제출 뒤 replace로 들어와도 새 key가 생겨 '앱 안에서 옴'으로 보임(PR #63 리뷰).
// 그래서 순번(hasAppHistory)을 봄. 상세 머리의 뒤로(fallback 목록)와 출고 처리의 뒤로, [취소](fallback 상세)가 같이 씀(#68)
export function useGoBack(fallback: string) {
    const navigate = useNavigate()
    return () => {
        if (hasAppHistory()) navigate(-1)
        else navigate(fallback)
    }
}

// SO-03 출고 처리, SO-06 도착 확인에서 그 주문의 상세(SO-02)로 돌아가기 — 처리 성공 뒤와 처리할 수 없는 주문의 [발주 상세].
// (아래 설명은 출고로 적었고 도착도 같음, SO-02 [도착 확인]도 state를 넘김)
// SO-02 [출고 처리]로 왔으면(state.from) 뒤로: 상세로 바꿔 열면 기록이 [목록, 상세, 상세]가 되어 SO-02의 뒤로가 같은 상세로 가서
// 한 번 헛돎(시연 흐름 4, 5단계). 그 밖(목록 행 메뉴, 주소 직접 입력)은 상세로 바꿔 열기 — 출고 화면이 기록에 남지 않게(SO-03 설계 결정 ③)
export function useReturnToDetail(soNumber: string) {
    const navigate = useNavigate()
    const fromDetail = (useLocation().state as { from?: unknown } | null)?.from === 'detail'
    return () => {
        if (fromDetail && hasAppHistory()) navigate(-1)
        else navigate(`/sales-orders/${soNumber}`, { replace: true })
    }
}
