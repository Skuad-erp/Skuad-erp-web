// 공통 버튼 — Figma 00 웹 컴포넌트 Button. 높이 40 · 모서리 6, 처리 중일 때만 잠금
import type { ComponentProps } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-text'

type ButtonProps = Omit<ComponentProps<'button'>, 'disabled'> & {
    variant?: Variant
    pending?: boolean // 처리 중 — 잠그고 '처리 중…'
}

const VARIANT: Record<Variant, string> = {
    primary: 'bg-primary px-5 text-body-strong text-white',
    secondary: 'border border-border-input bg-white px-5 text-body-strong text-text',
    danger: 'bg-danger px-5 text-body-strong text-white',
    'danger-text': 'px-3 text-body text-danger',
}
const PENDING = 'bg-divider px-5 text-body-strong text-text-secondary'

export function Button({ variant = 'primary', pending = false, type = 'button', className = '', children, ...rest }: ButtonProps) {
    return (
        <button
            {...rest}
            type={type}
            disabled={pending}
            className={`inline-flex h-10 shrink-0 cursor-pointer items-center justify-center rounded-md whitespace-nowrap disabled:cursor-default ${pending ? PENDING : VARIANT[variant]} ${className}`}
        >
            {pending ? '처리 중…' : children}
        </button>
    )
}
