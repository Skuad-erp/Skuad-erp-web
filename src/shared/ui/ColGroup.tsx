// useColumnWidths가 정한 열 너비. 고정 배치 표는 첫 줄 전에 이 너비로 열을 나눔
export function ColGroup({ widths }: { widths: readonly string[] }) {
    return (
        <colgroup>
            {/* 열 순서가 바뀌지 않아 순번을 key로 씀 */}
            {widths.map((width, i) => (
                <col key={i} style={{ width }} />
            ))}
        </colgroup>
    )
}
