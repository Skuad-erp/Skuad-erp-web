// 바깥 오류 경계(#120 I1). 안쪽 경계(사이드바 안 본문 자리) 밖인 로그인, 강제 비밀번호 변경, 가드, 레이아웃과 사이드바에서
// 난 오류를 사이드바 없이 화면 전체에 그림. 없으면 React Router 기본 화면(영문)이 뜸.
// 판단(403이면 CM-01, 그 밖은 500 화면)은 안쪽과 같은 RouteErrorPage에 맡기고, 본문 표시(main)만 여기서 붙임
// (안쪽은 AppLayout의 main 안에 그려짐)
import { RouteErrorPage } from './RouteErrorPage'

export function RootErrorPage() {
    return (
        <main>
            <RouteErrorPage />
        </main>
    )
}
