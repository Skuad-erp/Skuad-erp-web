// CM-01 접근 권한 없음 — 권한 밖 주소를 직접 열었을 때(RequireRole). 메뉴에서는 처음부터 숨김
import { ErrorView } from './ErrorView'

export function ForbiddenPage() {
    return (
        <ErrorView
            code="403"
            title="접근 권한이 없습니다"
            description={'이 화면은 현재 계정의 권한으로는 볼 수 없습니다.\n필요한 경우 본사 관리자에게 권한을 요청하세요.'}
        />
    )
}
