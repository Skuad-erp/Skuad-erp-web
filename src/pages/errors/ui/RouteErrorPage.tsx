// 라우트 에러 화면 — 화면이 던진 오류를 router의 errorElement가 받아 그린다
import { useEffect } from 'react'
import { useRouteError } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { ApiError } from '@/shared/api'
import { ForbiddenPage } from './ForbiddenPage'
import { UnexpectedErrorPage } from './UnexpectedErrorPage'

// 조회가 403(권한 없음)이면 그 화면 자리에 CM-01(app/queryClient의 throwOnError가 던짐).
// 그 밖의 오류(화면을 그리다 난 예외, 화면 파일 받기 실패)는 500 화면(#120). 다시 던지지 않음: 던지면 위쪽 경계로 올라가고,
// 맨 위에서는 React Router 기본 화면(영문)이 뜸. 안쪽 경계(router의 사이드바 안)와 바깥 경계(RootErrorPage) 둘 다 이걸 씀
export function RouteErrorPage() {
    const error = useRouteError()
    const queryClient = useQueryClient()

    // 403으로 끝난, 데이터 없는 조회를 캐시에서 지운다. throwOnError인 조회가 데이터 없이 오류로 캐시에 남아 있으면
    // TanStack Query는 다시 마운트될 때 요청을 보내지 않고(오류 화면 반복을 막으려 retryOnMount를 끔) 그 오류를 바로
    // 다시 던진다 → 다른 화면에 갔다 와도 서버에 다시 묻지 않고 CM-01이 그대로(12/7 브라우저 확인). 지우면 다시 열 때
    // 새로 요청해 지금 권한으로 판단.
    // - 데이터가 있는 조회는 남김: 실패한 조회는 무효 표시(isInvalidated)가 붙어 데이터가 있으면 마운트 때 늘 다시 요청함
    //   (retryOnMount는 데이터가 없을 때만 봄). 지우면 이 처리에서 빠진 조회(소속 목록)의 이전 값까지 잃음(PR #12 리뷰 2차)
    // - 던진 조회 하나만이 아니라 함께 403으로 끝난 조회도: 한 화면의 조회 둘이 함께 실패하면 던져지는 건 하나뿐이라
    //   나머지가 다음 방문 때 CM-01을 다시 띄움(PR #12 리뷰)
    // - 지켜보는 화면이 없는 것만: 던진 화면은 이 effect 전에 내려가 구독이 끊겼고(React는 지운 화면의 effect 정리를
    //   새 effect보다 먼저 돌림), 사이드바처럼 경계 밖에서 아직 쓰는 조회는 건드리지 않음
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
