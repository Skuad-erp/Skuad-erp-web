// 공통 버튼 — Figma 00 웹 컴포넌트 Button. 높이 40, 모서리 6. 누를 수 없는 때는 둘뿐: 처리 중(pending)과 잠금(locked)
import type { ComponentProps, MouseEvent } from 'react'

type Variant = 'primary' | 'secondary' | 'danger' | 'danger-outline' | 'danger-text' | 'primary-text'

type ButtonProps = Omit<ComponentProps<'button'>, 'disabled'> & {
    variant?: Variant
    pending?: boolean // 처리 중 — 잠그고 '처리 중…'
    // 잠금 — 글자는 그대로, 바탕만 회색(Figma SO-02 btn/approve 비활성 E3E6EA = divider). 재고 부족일 때 승인, 처리 결과 확인 중(CM-08).
    // disabled가 아니라 aria-disabled: 커서가 머물던 버튼이 잠겨도 커서가 body로 빠지지 않고(ConfirmModal [돌아가기]와 같은 이유),
    // 화면 읽기 프로그램이 '흐리게 표시됨'으로 읽어 줌
    locked?: boolean
}

const VARIANT: Record<Variant, string> = {
    primary: 'bg-primary px-5 text-body-strong text-white',
    secondary: 'border border-border-input bg-white px-5 text-body-strong text-text',
    danger: 'bg-danger px-5 text-body-strong text-white',
    // 흰 바탕에 빨간 글자 — 상세 머리의 [거절](Figma SO-02 btn/reject). 실제 실행은 모달 안의 빨간 채움 버튼
    'danger-outline': 'border border-border-input bg-white px-5 text-body-strong text-danger',
    'danger-text': 'px-3 text-body text-danger',
    // 바탕 없는 남색 글자: US-03 패널 왼쪽 아래 [정지 해제](화면 명세 'color/primary'). 정지는 위 danger-text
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
    'aria-disabled': ariaDisabled, // 쓰는 쪽이 따로 거는 잠금 표시(ConfirmModal [돌아가기]) — 잠금과 합침
    children,
    ...rest
}: ButtonProps) {
    // aria-disabled는 브라우저가 누름을 막아 주지 않아 여기서 막음(type="submit"이면 양식 제출까지 막으려고 preventDefault)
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
