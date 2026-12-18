// 앱 시작 재발급 중 화면. 보통 순식간이라 스피너 없이 화면 읽기용 문구만 둠
export function FullPageLoading() {
    return (
        <div role="status" className="sr-only">
            불러오는 중
        </div>
    )
}
