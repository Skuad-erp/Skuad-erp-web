// 라우트 에러 화면 — 화면이 던진 오류를 router의 errorElement가 받아 그린다
import { useEffect } from 'react'
import { useRouteError } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { ForbiddenPage } from './ForbiddenPage'

// 조회가 403(권한 없음)이면 그 화면 자리에 CM-01(app/queryClient의 throwOnError가 던짐).
// 그 밖의 오류는 다시 던져 지금까지와 같은 기본 동작 — 500 서버 오류 화면은 다듬기 이슈
export function RouteErrorPage() {
    const error = useRouteError()
    const queryClient = useQueryClient()

    // 던진 조회를 캐시에서 지운다. throwOnError인 조회가 오류로 캐시에 남아 있으면 TanStack Query는 다시 마운트될 때
    // 요청을 보내지 않고(오류 화면 반복을 막으려 retryOnMount를 끔) 그 오류를 바로 다시 던진다 → 다른 화면에 갔다 와도
    // 서버에 다시 묻지 않고 CM-01이 그대로(12/7 브라우저 확인). 지우면 다시 열 때 새로 요청해 지금 권한으로 판단
    useEffect(() => {
        queryClient.removeQueries({ predicate: (query) => query.state.error === error })
    }, [queryClient, error])

    if (error instanceof ApiError && error.status === 403) return <ForbiddenPage />
    throw error
}
