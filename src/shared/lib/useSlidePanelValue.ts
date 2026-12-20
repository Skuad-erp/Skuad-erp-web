// 밀려 나오는 상세 패널(shared/ui SlidePanel)에 그릴 값. 재고 조회(IV-01)와 사용자 목록(US-01)이 같이 씀(12/21)
// 고른 값(주소의 ?selected=)을 받아, 닫히는 동안에도 보던 값을 남김. 바로 비우면 빈 패널이 밀려 나감
// 다 닫히면 비워 상세 조회도 멈춤
import { useEffect, useState } from 'react'

// 나오고 들어가는 시간. SlidePanel의 duration-300과 같게
const SLIDE_MS = 300

export function useSlidePanelValue(selected: string | undefined) {
    const [last, setLast] = useState(selected)
    if (selected && selected !== last) setLast(selected)
    useEffect(() => {
        if (selected) return
        const timer = setTimeout(() => setLast(undefined), SLIDE_MS)
        return () => clearTimeout(timer)
    }, [selected])
    return selected ?? last
}
