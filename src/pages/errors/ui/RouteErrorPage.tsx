// 라우트 에러 화면 — 화면이 던진 오류를 router의 errorElement가 받아 그린다
import { useRouteError } from 'react-router'
import { ApiError } from '@/shared/api'
import { ForbiddenPage } from './ForbiddenPage'

// 조회가 403(권한 없음)이면 그 화면 자리에 CM-01(app/queryClient의 throwOnError가 던짐).
// 그 밖의 오류는 다시 던져 지금까지와 같은 기본 동작 — 500 서버 오류 화면은 다듬기 이슈
export function RouteErrorPage() {
    const error = useRouteError()
    if (error instanceof ApiError && error.status === 403) return <ForbiddenPage />
    throw error
}
