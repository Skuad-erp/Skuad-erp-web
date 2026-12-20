// 목록 줄 끝 글자 버튼([수정]). 행 메뉴를 거치지 않고 바로 엶(12/20)
// 줄을 누르면 상세로 가는 표에서도 줄 클릭이 같이 일어나지 않게 막음
import { Link } from 'react-router'

type TextActionProps = {
    children: string
    label: string // 화면 읽기 프로그램용 이름('PO-2026-0008 수정'처럼 대상을 붙임)
} & ({ to: string; state?: unknown; onClick?: never } | { onClick: () => void; to?: never; state?: never })

// 마우스를 올리면 굵게, 밑줄. 한글은 굵게 해도 글자 폭이 같아 옆 글자가 밀리지 않음
const CLASS = 'cursor-pointer text-body whitespace-nowrap text-text-secondary hover:font-bold hover:text-text hover:underline'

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
