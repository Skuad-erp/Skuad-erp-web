// 공통 버튼. 누를 수 없는 때는 처리 중(pending)과 잠금(locked) 둘뿐
import type { ComponentProps, MouseEvent } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-outline' | 'danger-text' | 'primary-text'

type ButtonProps = Omit<ComponentProps<'button'>, 'disabled'> & {
    variant?: Variant
    pending?: boolean // 처리 중이면 잠그고 '처리 중…'
    // 잠금: 바탕만 회색. disabled 대신 aria-disabled라 포커스가 버튼에 남음
    locked?: boolean
}

const VARIANT: Record<Variant, string> = {
    primary: 'bg-primary px-5 text-body-strong text-white',
    secondary: 'border border-border-input bg-white px-5 text-body-strong text-text',
    danger: 'bg-danger px-5 text-body-strong text-white',
    // 흰 바탕에 빨간 글자(상세 머리의 거절)
    'danger-outline': 'border border-border-input bg-white px-5 text-body-strong text-danger',
    'danger-text': 'px-3 text-body text-danger',
    // 바탕 없는 남색 글자(정지 해제)
    'primary-text': 'px-3 text-body text-primary',
}
const INACTIVE = 'cursor-default bg-divider px-5 text-body-strong text-text-secondary'

export function Button({
    variant = 'primary',
    pending = false,
    locked = false,
    type = 'button',
    className = '',
    onClick,
    'aria-disabled': ariaDisabled, // 쓰는 쪽이 따로 거는 잠금 표시와 합침
    children,
    ...rest
}: ButtonProps) {
    // aria-disabled는 누름을 막지 않아 여기서 막음(submit이면 제출도 막으려고 preventDefault)
    const handleClick = (e: MouseEvent<HTMLButtonElement>) => {
        if (locked) e.preventDefault()
        else onClick?.(e)
    }
    return (
        <button
            {...rest}
            type={type}
            disabled={pending}
            aria-disabled={locked || ariaDisabled}
            onClick={handleClick}
            className={`inline-flex h-10 shrink-0 items-center justify-center rounded-md whitespace-nowrap ${
                pending || locked ? INACTIVE : `cursor-pointer ${VARIANT[variant]}`
            } ${className}`}
        >
            {pending ? '처리 중…' : children}
        </button>
    )
}
