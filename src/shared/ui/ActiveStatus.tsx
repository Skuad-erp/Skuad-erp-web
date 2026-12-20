// 기준 정보 목록(IM-01, WH-01, PO-04)의 상태 칸. 바꿀 권한이 있으면 활성, 비활성 글자 자체가 버튼(12/20)
// 누른 뒤 동작은 화면이 정함(비활성은 확인 모달, 재활성은 바로). 두 상태가 같은 버튼이라 바뀌어도 키보드 커서가 남음
// 활성, 비활성 버튼 폭을 76px로 같게 해 줄마다 옆 [수정] 자리가 같음('● 비활성'이 72px 남짓이라 여유를 둠)
import { ROW_BUTTON } from './rowButton'
import { StatusDot } from './StatusDot'

type ActiveStatusProps = {
    active: boolean
    name: string // 대상 코드. 화면 읽기 프로그램이 'WH-BR-001 활성, 켜짐'처럼 읽음
    onToggle?: () => void // 없으면 글자만(권한 없음)
}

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
            className={`${ROW_BUTTON} min-w-19 justify-center`}
        >
            {status}
        </button>
    )
}
