// 날짜 칸. 브라우저 날짜 칸은 언어 설정대로 '2026. 09. 21.'처럼 그려서 표의 날짜(2026-09-21)와 모양이 달라짐
// 글자는 직접 그리고 달력만 브라우저 것을 띄움. 값은 API와 같은 yyyy-MM-dd 글자
import { useRef, type Ref } from 'react'
import { IconCalendar } from '@tabler/icons-react'

type DateInputProps = {
    label: string // 읽어 주는 이름. 고른 날짜를 덧붙여 읽음
    value: string // yyyy-MM-dd, 없으면 ''
    onChange: (value: string) => void // 달력에서 지우면 ''
    onBlur?: () => void
    min?: string
    max?: string
    id?: string // 보이는 label의 htmlFor
    ref?: Ref<HTMLButtonElement> // 폼의 setFocus, 오류 칸 포커스
    readOnly?: boolean // 결과를 모르는 요청의 값으로 고정
    required?: boolean // 버튼에는 aria-required가 없어 읽는 이름에 '필수'를 넣음(칸 옆 *는 aria-hidden)
    invalid?: boolean
    describedBy?: string
    className?: string // 너비. 없으면 부모 폭
}

export function DateInput({
    label,
    value,
    onChange,
    onBlur,
    min,
    max,
    id,
    ref,
    readOnly = false,
    required = false,
    invalid = false,
    describedBy,
    className = '',
}: DateInputProps) {
    const picker = useRef<HTMLInputElement>(null)
    const open = () => {
        if (readOnly) return
        try {
            picker.current?.showPicker()
        } catch {
            // 달력을 못 띄우는 브라우저면 값은 그대로 둠
        }
    }

    return (
        <div className={`relative ${className}`}>
            <button
                ref={ref}
                id={id}
                type="button"
                aria-label={`${label}${required ? ', 필수' : ''}, ${value || '날짜 없음'}`}
                aria-describedby={describedBy}
                aria-invalid={invalid || undefined}
                aria-disabled={readOnly || undefined}
                onClick={open}
                onBlur={onBlur}
                className={`flex h-10 w-full items-center justify-between gap-2 rounded-md border px-3.5 text-left text-body outline-none ${
                    readOnly ? 'cursor-default bg-surface-readonly' : 'cursor-pointer bg-white'
                } ${invalid ? 'border-danger' : 'border-border-input focus-visible:border-primary'}`}
            >
                <span className={value ? 'text-text' : 'text-text-hint'}>{value || '날짜 선택'}</span>
                <IconCalendar size={16} aria-hidden className="shrink-0 text-text-secondary" />
            </button>
            {/* 달력만 띄우는 브라우저 날짜 칸. 칸 자리에 겹쳐 둬야 달력이 칸 바로 아래에 뜸 */}
            <input
                ref={picker}
                type="date"
                tabIndex={-1}
                aria-hidden
                value={value}
                min={min}
                max={max}
                onChange={(e) => onChange(e.target.value)}
                className="pointer-events-none absolute inset-0 opacity-0"
            />
        </div>
    )
}
