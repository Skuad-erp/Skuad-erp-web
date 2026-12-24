// 500 화면. 화면을 그리다 난 예외와 화면 파일 받기 실패가 옴
// 서버 5xx는 여기 오지 않아 제목에 '서버'를 넣지 않음
import { ErrorView } from './ErrorView'

// [다시 시도]는 새로고침: 배포 뒤 옛 화면 파일은 서버에 없어 새 index.html을 받아야 고쳐짐
// 로그인은 앱 시작 재발급으로 그대로 유지됨
const reload = () => window.location.reload()

export function UnexpectedErrorPage() {
    return (
        <ErrorView
            code="500"
            title="화면을 표시하지 못했습니다"
            description={'일시적인 문제일 수 있습니다. 다시 시도해 주세요.\n계속되면 시스템 관리자에게 알려 주세요.'}
            onRetry={reload}
        />
    )
}
