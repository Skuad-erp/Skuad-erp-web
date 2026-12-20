// 필터 줄 끝의 [초기화]. 무엇을 지울지는 화면이 onClick으로 정함
import { IconRestore } from '@tabler/icons-react'

const BUTTON = [
    'flex h-10 w-22 shrink-0 cursor-pointer items-center justify-center gap-1.5',
    'rounded-md border border-border-input bg-white text-body text-text',
].join(' ')

export function ResetButton({ onClick }: { onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className={BUTTON}>
            <IconRestore size={16} aria-hidden />
            초기화
        </button>
    )
}
