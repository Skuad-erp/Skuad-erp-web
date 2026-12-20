// 목록 줄 끝 [수정] 버튼. 행 메뉴를 거치지 않고 바로 엶(12/20). 모양은 상태 칸 버튼과 같은 테두리 칸
// 줄을 누르면 상세로 가는 표에서도 줄 클릭이 같이 일어나지 않게 막음
import { Link } from 'react-router'
import { ROW_BUTTON } from './rowButton'

type TextActionProps = {
    children: string
    label: string // 화면 읽기 프로그램용 이름('PO-2026-0008 수정'처럼 대상을 붙임)
} & ({ to: string; state?: unknown; onClick?: never } | { onClick: () => void; to?: never; state?: never })

const CLASS = `${ROW_BUTTON} text-body text-text`

export function TextAction({ children, label, ...target }: TextActionProps) {
    if (target.to !== undefined) {
        return (
            <Link to={target.to} state={target.state} onClick={(e) => e.stopPropagation()} aria-label={label} className={CLASS}>
                {children}
            </Link>
        )
    }
    return (
        <button
            type="button"
            onClick={(e) => {
                e.stopPropagation()
                target.onClick()
            }}
            aria-label={label}
            className={CLASS}
        >
            {children}
        </button>
    )
}
