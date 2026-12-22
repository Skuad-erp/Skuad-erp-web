// 필터 줄의 켜고 끄는 버튼(지연). 다른 필터와 함께 걸리고, 다시 누르면 꺼짐
import type { Icon } from '@tabler/icons-react'

type FilterToggleProps = {
    label: string
    icon: Icon
    pressed: boolean
    onChange: (pressed: boolean) => void
}

// 폭 고정: 켜면 글자가 굵어져도 옆 칸이 밀리지 않게
const BUTTON = 'flex h-10 w-18 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-md border'
const ON = 'border-primary bg-nav-selected text-body-strong text-primary'
const OFF = 'border-border-input bg-white text-body text-text'

export function FilterToggle({ label, icon: LeadingIcon, pressed, onChange }: FilterToggleProps) {
    return (
        <button
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(!pressed)}
            className={`${BUTTON} ${pressed ? ON : OFF}`}
        >
            <LeadingIcon size={16} aria-hidden />
            {label}
        </button>
    )
}
