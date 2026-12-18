// 바깥 오류 경계. 사이드바 밖에서 난 오류를 화면 전체에 그림
// 판단은 RouteErrorPage에 맡기고 main만 붙임(안쪽은 AppLayout의 main 안에 그려짐)
import { RouteErrorPage } from './RouteErrorPage'

export function RootErrorPage() {
    return (
        <main>
            <RouteErrorPage />
        </main>
    )
}
