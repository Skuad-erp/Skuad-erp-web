// 목록 상태 칸 버튼(색 점과 글자). 지금 상태를 보여 주고, 누르면 화면이 정한 처리를 함
// 활성 스위치(ActiveStatus)와 사용자 정지, 정지 해제(US-01, 12/21)가 같이 씀
// 줄을 누르면 상세가 열리는 표라 줄 클릭이 같이 일어나지 않게 막음
import type { ComponentProps } from 'react'
import { ROW_BUTTON } from './rowButton'
import { StatusDot, type StatusTone } from './StatusDot'

type StatusButtonProps = Omit<ComponentProps<'button'>, 'type' | 'onClick' | 'className' | 'children'> & {
    tone: StatusTone
    label: string // 보이는 상태 글자
    onClick?: () => void // 없으면 글자만(권한 없음, 바꿀 수 없는 줄)
    wide?: boolean // 네 글자 상태('변경 대기')가 있는 열. 줄마다 버튼 폭을 같게
    keepPlace?: boolean // 글자만일 때도 버튼과 같은 자리에. 버튼 줄과 글자 줄이 섞인 열에서 점 위치를 맞춤
}

// 폭 최소 76px: '● 비활성'이 72px 남짓이라 여유를 둠. wide는 '● 변경 대기'(86px)가 들어가는 88px
export function StatusButton({ tone, label, onClick, wide = false, keepPlace = false, ...rest }: StatusButtonProps) {
    const status = <StatusDot tone={tone}>{label}</StatusDot>
    const minWidth = wide ? 'min-w-22' : 'min-w-19'
    if (!onClick) return keepPlace ? <span className={`inline-flex justify-center px-2.5 ${minWidth}`}>{status}</span> : status
    return (
        <button
            type="button"
            {...rest}
            onClick={(e) => {
                e.stopPropagation()
                onClick()
            }}
            className={`${ROW_BUTTON} ${minWidth} justify-center`}
        >
            {status}
        </button>
    )
}
