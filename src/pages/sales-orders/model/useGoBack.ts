import { useNavigate } from 'react-router'

// '온 곳으로 돌아가기'. 이 탭에서 앱이 쌓은 이전 기록이 있으면 뒤로(목록의 검색, 기간, 페이지 유지), 없으면 fallback으로.
// location.key로는 못 가림: 새 탭에서 SO-05 제출 뒤 replace로 들어와도 새 key가 생겨 '앱 안에서 옴'으로 보임(PR #63 리뷰).
// React Router가 history.state에 적는 순번 idx(push면 +1, replace면 그대로)를 봄. 내부 값이라 없으면 fallback으로.
// 상세 머리의 뒤로(fallback 목록)와 출고 처리의 뒤로, [취소](fallback 상세)가 같이 씀(#68)
export function useGoBack(fallback: string) {
    const navigate = useNavigate()
    return () => {
        const idx = (window.history.state as { idx?: unknown } | null)?.idx
        if (typeof idx === 'number' && idx > 0) navigate(-1)
        else navigate(fallback)
    }
}
