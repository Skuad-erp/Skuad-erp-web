// 공통 입력칸 — Figma 00 웹 컴포넌트 Field. 이름표 + 칸 + 아래 안내(오류면 danger)
import { useId, useState, type ComponentProps } from 'react'
import { IconEye, IconEyeOff } from '@tabler/icons-react'

type TextFieldProps = Omit<ComponentProps<'input'>, 'className'> & {
    label: string
    hint?: string // 아래 회색 안내
    error?: string // 있으면 테두리 · 아래 글자가 danger (hint 대신)
}

export function TextField({ label, hint, error, type = 'text', readOnly, id, ...rest }: TextFieldProps) {
    const autoId = useId()
    const inputId = id ?? autoId
    const messageId = `${inputId}-message`
    const [shown, setShown] = useState(false) // 비밀번호 보기
    const isPassword = type === 'password'
    const message = error ?? hint

    const border = error ? 'border-danger' : readOnly ? 'border-border-input' : 'border-border-input focus-within:border-primary'

    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="text-caption-strong text-text-secondary">{label}</label>
            <div className={`flex h-10 items-center rounded-md border px-3.5 ${border} ${readOnly ? 'bg-surface-readonly' : 'bg-white'}`}>
                <input
                    {...rest} // RHF register의 name · onChange · onBlur · ref가 여기로
                    id={inputId}
                    type={isPassword && shown ? 'text' : type}
                    readOnly={readOnly}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={message ? messageId : undefined}
                    className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint"
                />
                {isPassword && (
                    <button type="button" onClick={() => setShown((v) => !v)} aria-label={shown ? '비밀번호 숨기기' : '비밀번호 보기'} className="ml-2 cursor-pointer text-text-secondary">
                        {shown ? <IconEyeOff size={20} stroke={1.5} aria-hidden /> : <IconEye size={20} stroke={1.5} aria-hidden />}
                    </button>
                )}
            </div>
            {message && <p id={messageId} className={`text-caption ${error ? 'text-danger' : 'text-text-hint'}`}>{message}</p>}
        </div>
    )
}
