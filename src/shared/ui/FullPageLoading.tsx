// 앱 시작 재발급 중 전체 화면 — Figma · 명세에 없어 빈 화면 + 보조기기용 '불러오는 중'만(설계 8장, 12/3).
// 스피너를 그리지 않는 이유: 재발급은 보통 순식간이라 그리면 한 번 깜빡이기만 함
export function FullPageLoading() {
    return (
        <div role="status" className="sr-only">
            불러오는 중
        </div>
    )
}
