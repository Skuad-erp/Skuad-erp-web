// 공통 입력칸 — Figma 00 웹 컴포넌트 Field. 이름표 + 칸 + 아래 안내(오류면 danger)
import { useId, useState, type ComponentProps } from 'react'
import { IconEye, IconEyeOff, type Icon } from '@tabler/icons-react'

type TextFieldProps = Omit<ComponentProps<'input'>, 'className'> & {
    label: string
    hint?: string // 아래 회색 안내
    error?: string // 있으면 테두리 · 아래 글자가 danger (hint 대신)
    invalid?: boolean // 아래 문구 없이 테두리만 danger — 다른 곳(AU-02 조건 상자)이 이유를 알려 줄 때
    icon?: Icon // 칸 왼쪽 아이콘(AU-02 자물쇠)
    required?: boolean // 이름표 뒤 빨간 *(다른 양식의 필수 칸과 같은 모양, PO-05). 칸에도 required를 붙여 화면 읽기가 필수로 읽음
}

export function TextField({
    label,
    hint,
    error,
    invalid = false,
    icon: LeadingIcon,
    type = 'text',
    readOnly,
    required,
    id,
    'aria-describedby': describedBy, // 칸 밖의 설명(AU-02 조건 상자) — 아래 안내 문구 id와 함께 붙임
    ...rest
}: TextFieldProps) {
    const autoId = useId()
    const inputId = id ?? autoId
    const messageId = `${inputId}-message`
    const [shown, setShown] = useState(false) // 비밀번호 보기
    const isPassword = type === 'password'
    const message = error ?? hint
    const isInvalid = invalid || error !== undefined

    const border = isInvalid ? 'border-danger' : readOnly ? 'border-border-input' : 'border-border-input focus-within:border-primary'

    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-caption-strong text-text-secondary">
                {label}
                {required && <span className="text-danger" aria-hidden> *</span>}
            </label>
            <div className={`flex h-10 items-center rounded-md border px-3.5 ${border} ${readOnly ? 'bg-surface-readonly' : 'bg-white'}`}>
                {LeadingIcon && <LeadingIcon size={16} className="mr-2.5 shrink-0 text-text-secondary" aria-hidden />}
                <input
                    {...rest} // RHF register의 name · onChange · onBlur · ref가 여기로
                    id={inputId}
                    type={isPassword && shown ? 'text' : type}
                    readOnly={readOnly}
                    required={required}
                    aria-invalid={isInvalid ? true : undefined}
                    aria-describedby={[describedBy, message ? messageId : undefined].filter(Boolean).join(' ') || undefined}
                    className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint"
                />
                {isPassword && (
                    <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? '비밀번호 숨기기' : '비밀번호 보기'} className="ml-2 cursor-pointer text-text-secondary">
                        {shown ? <IconEyeOff size={20} stroke={1.5} aria-hidden /> : <IconEye size={20} stroke={1.5} aria-hidden />}
                    </button>
                )}
            </div>
            {message && <p id={messageId} className={`text-caption ${isInvalid ? 'text-danger' : 'text-text-hint'}`}>{message}</p>}
        </div>
    )
}
