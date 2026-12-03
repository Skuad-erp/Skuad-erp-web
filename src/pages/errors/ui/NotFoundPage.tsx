// CM-02 페이지 없음 — 없는 주소(router의 '*'). 다른 지점 데이터의 404는 상세 화면 안 '찾을 수 없음'으로 따로 처리
import { ErrorView } from './ErrorView'
import { useHomeLink } from '../model/useHomeLink'

export function NotFoundPage() {
    const home = useHomeLink()

    return (
        <ErrorView
            code="404"
            title="페이지를 찾을 수 없습니다"
            description={`주소가 바뀌었거나 삭제된 화면입니다.\n이전 화면으로 돌아가거나 ${home.name}에서 다시 찾아 주세요.`}
        />
    )
}
