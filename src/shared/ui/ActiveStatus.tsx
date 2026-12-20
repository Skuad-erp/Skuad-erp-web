// 기준 정보 목록(IM-01, WH-01, PO-04)의 상태 칸. 바꿀 권한이 있으면 활성, 비활성 글자 자체가 버튼(12/20)
// 누른 뒤 동작은 화면이 정함(비활성은 확인 모달, 재활성은 바로). 두 상태가 같은 버튼이라 바뀌어도 키보드 커서가 남음
import { StatusDot } from './StatusDot'

type ActiveStatusProps = {
    active: boolean
    name: string // 대상 코드. 화면 읽기 프로그램이 'WH-BR-001 활성, 켜짐'처럼 읽음
    onToggle?: () => void // 없으면 글자만(권한 없음)
}

// 테두리를 늘 둬 누를 수 있는 칸인 게 보이게. 색은 [초기화] 같은 흰 버튼과 같은 border-input
const BUTTON =
    'inline-flex h-7 cursor-pointer items-center rounded-full border border-border-input bg-white px-2.5 hover:border-text-secondary hover:bg-surface-subtle'

export function ActiveStatus({ active, name, onToggle }: ActiveStatusProps) {
    const status = <StatusDot tone={active ? 'success' : 'muted'}>{active ? '활성' : '비활성'}</StatusDot>
    if (!onToggle) return status
    return (
        <button
            type="button"
            role="switch"
            aria-checked={active}
            aria-label={`${name} 활성`}
            title={active ? '비활성으로 바꾸기' : '활성으로 바꾸기'}
            onClick={(e) => {
                e.stopPropagation()
                onToggle()
            }}
            className={BUTTON}
        >
            {status}
        </button>
    )
}
