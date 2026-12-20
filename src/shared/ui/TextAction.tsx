// 목록 줄 끝 글자 버튼([수정], [비활성] 등). 행 메뉴를 거치지 않고 바로 엶(12/20)
// 줄을 누르면 상세로 가는 표에서도 줄 클릭이 같이 일어나지 않게 막음
import { Link } from 'react-router'

type TextActionProps = {
    children: string
    label: string // 화면 읽기 프로그램용 이름('PO-2026-0008 수정'처럼 대상을 붙임)
    tone?: 'default' | 'danger'
} & ({ to: string; state?: unknown; onClick?: never } | { onClick: () => void; to?: never; state?: never })

// 마우스를 올리면 굵게, 밑줄. 한글은 굵게 해도 글자 폭이 같아 옆 글자가 밀리지 않음.
// 위험 동작도 평소엔 회색(줄마다 빨간 글자가 늘어서지 않게), 올렸을 때만 빨강
const TONE = {
    default: 'text-text-secondary hover:text-text',
    danger: 'text-text-secondary hover:text-danger',
} as const

export function TextAction({ children, label, tone = 'default', ...target }: TextActionProps) {
    const className = `cursor-pointer text-body whitespace-nowrap hover:font-bold hover:underline ${TONE[tone]}`
    if (target.to !== undefined) {
        return (
            <Link to={target.to} state={target.state} onClick={(e) => e.stopPropagation()} aria-label={label} className={className}>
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
            className={className}
        >
            {children}
        </button>
    )
}
