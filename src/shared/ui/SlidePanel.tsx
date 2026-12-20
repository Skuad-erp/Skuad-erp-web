// 목록 오른쪽에서 밀려 나오고 들어가는 상세 패널 자리. 재고 조회(IV-01)와 사용자 목록(US-01)이 같이 씀(12/21)
// 폭을 0과 416(간격 16 + 패널 400) 사이로 바꿔 표가 같이 줄고 늘어남. 안쪽 폭은 고정이라 패널이 오른쪽으로 밀려 나감
// 닫힌 동안은 inert(나가는 중인 패널에 키보드 커서가 가지 않게). 닫히는 동안 그릴 값은 shared/lib useSlidePanelValue
import type { ReactNode } from 'react'

export function SlidePanel({ open, children }: { open: boolean; children: ReactNode }) {
    return (
        <div
            inert={!open}
            className={`flex shrink-0 overflow-hidden transition-[width] duration-300 ease-out motion-reduce:transition-none ${
                open ? 'w-104' : 'w-0'
            }`}
        >
            <div className="flex w-104 shrink-0 pl-4">{children}</div>
        </div>
    )
}
