// 표 열 너비(12/21). 전에는 너비를 안 준 열 하나가 남는 폭을 다 가져 넓은 화면에서 그 열 뒤에 큰 빈칸이 생겼음
// 이제 width는 1440 화면에서 보일 폭이고, 표가 그 합보다 넓으면 남는 폭을 고정이 아닌 열이 width에 비례해 나눠 가짐
// CSS 고정 배치는 px 열과 남는 폭의 배분을 같이 정할 수 없어(남는 폭은 너비 없는 열에 똑같이 감) 표 폭을 재서 정함
import { useCallback, useState, useSyncExternalStore } from 'react'

export type ColumnWidth = {
    width: number // px. 표 최소 폭은 이 합(더 좁으면 가로 스크롤)
    fixed?: boolean // 넓어져도 그대로. 상태 버튼과 [수정]처럼 붙어 있어야 하는 칸, 입력칸
}

export function useColumnWidths(columns: readonly ColumnWidth[]) {
    // ref 대신 state: 표가 붙으면 다시 그려 그 자리에서 폭을 읽음(첫 화면부터 맞는 비율)
    const [table, setTable] = useState<HTMLTableElement | null>(null)
    // 표 폭은 브라우저 레이아웃 값이라 바깥 값처럼 구독. 바뀌면 그리기 전에 다시 계산함
    const subscribe = useCallback(
        (onChange: () => void) => {
            if (!table) return () => {}
            const observer = new ResizeObserver(onChange)
            observer.observe(table)
            return () => observer.disconnect()
        },
        [table],
    )
    const tableWidth = useSyncExternalStore(subscribe, () => table?.offsetWidth ?? 0)

    const minWidth = columns.reduce((sum, col) => sum + col.width, 0)
    const growing = columns.reduce((sum, col) => sum + (col.fixed ? 0 : col.width), 0)
    const total = Math.max(tableWidth, minWidth)
    const extra = total - minWidth
    // 비율(%)로 넘김. 표 폭이 바뀐 뒤 다시 계산하기 전에도 합이 100%라 표가 넘치지 않음
    const widths = columns.map((col) => {
        const width = col.fixed || growing === 0 ? col.width : col.width + (extra * col.width) / growing
        return `${(width / total) * 100}%`
    })
    // 받는 쪽은 나눠 받음. 한 객체로 쓰면 린트(react-hooks/refs)가 객체 전체를 ref로 봄
    return { tableRef: setTable, minWidth, widths }
}
