// 500 화면 오류(화면 명세 CM '500 서버 오류 화면'). 화면을 그리다 난 예외와 화면 파일 받기 실패가 옴(#120).
// 서버 5xx는 여기 오지 않음: 조회는 화면 안 '불러오지 못했습니다'(CM-10), 처리 요청은 토스트와 CM-08.
// 그래서 숫자 '500'은 명세의 화면 이름을 따르고 제목에는 '서버'를 넣지 않음(#120 A1). Figma에 없어 CM-01, CM-02와 같은 배치
import { ErrorView } from './ErrorView'

// [다시 시도]는 페이지 새로고침(#120 B1): 배포로 파일 이름이 바뀐 뒤 옛 화면 파일은 서버에 없어(404) 새 index.html을 받아야
// 고쳐짐(nginx가 index.html은 캐시하지 않음). 메모리의 Access 토큰은 사라지지만 앱 시작 재발급(Refresh 쿠키)으로 로그인은 그대로
const reload = () => window.location.reload()

export function UnexpectedErrorPage() {
    return (
        <ErrorView
            code="500"
            title="화면을 표시하지 못했습니다"
            description={'일시적인 문제일 수 있습니다. 다시 시도해 주세요.\n계속되면 본사 관리자에게 알려 주세요.'}
            onRetry={reload}
        />
    )
}
