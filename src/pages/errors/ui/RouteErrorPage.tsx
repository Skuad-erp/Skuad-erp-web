// 라우트 에러 화면. 화면이 던진 오류를 errorElement가 받아 그림
import { useEffect } from 'react'
import { useRouteError } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { ForbiddenPage } from './ForbiddenPage'
import { UnexpectedErrorPage } from './UnexpectedErrorPage'

// 조회 403이면 CM-01, 그 밖은 500 화면. 다시 던지면 맨 위에서 React Router 기본 화면(영문)이 떠서 안 던짐
export function RouteErrorPage() {
    const error = useRouteError()
    const queryClient = useQueryClient()

    // 403으로 끝난, 데이터 없는 조회를 캐시에서 지움. 남아 있으면 다시 와도 요청 없이 CM-01이 그대로 뜸
    // 같이 403으로 끝난 조회도 지움(던져지는 건 하나뿐이라). 데이터가 있는 조회는 마운트 때 다시 요청하니 남김
    // 지켜보는 화면이 있는 조회(사이드바 등)는 건드리지 않음
    useEffect(() => {
        queryClient.removeQueries({
            predicate: (query) =>
                query.state.status === 'error' &&
                query.state.data === undefined &&
                query.state.error instanceof ApiError &&
                query.state.error.status === 403 &&
                query.getObserversCount() === 0,
        })
    }, [queryClient, error])

    if (error instanceof ApiError && error.status === 403) return <ForbiddenPage />
    return <UnexpectedErrorPage />
}
