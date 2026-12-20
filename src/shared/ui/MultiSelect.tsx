// 필터 줄 선택칸(여러 개 고르기). 누를 때마다 바로 적용, 아무것도 안 고르면 '전체'
// selectAll이면 맨 위 '전체' 체크(12/20): 전체는 모두 체크된 모양이라 한두 개만 빼기 쉬움. 값은 그대로 빈 배열(파라미터 생략)
import { useCallback, useId, useRef, useState } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconChevronDown } from '@tabler/icons-react'
import { DROPDOWN_PANEL, DROPDOWN_ROW, useCloseOnOutsidePointer } from './dropdown'
import type { SelectOption } from './Select'

type MultiSelectProps = {
    label: string // 칸 안 앞 글자이자 목록 이름
    icon?: Icon // 앞 아이콘
    values: readonly string[] // 고른 값(비었으면 '전체')
    options: readonly SelectOption[] // 후보는 API에서 옴
    onChange: (values: string[]) => void // 후보 순서대로
    emptyLabel?: string // 아무것도 안 고른 칸의 글자. 서버 기본이 전체가 아니면 그 뜻으로
    disabled?: boolean // 고정(지점 사용자는 자기 지점). 후보가 아직 없을 때도 잠금
    selectAll?: boolean // 맨 위 '전체' 체크. 모두 고르면 전체(빈 배열)로 바꿔 보냄
    className?: string // 너비
}

export function MultiSelect({
    label,
    icon: LeadingIcon,
    values,
    options,
    onChange,
    emptyLabel = '전체',
    disabled = false,
    selectAll = false,
    className = '',
}: MultiSelectProps) {
    const [open, setOpen] = useState(false)
    // '전체'를 풀어 모두 빈 칸인 때. 값은 여전히 전체라 목록은 그대로고, 닫으면 다시 전체 모양
    const [clearing, setClearing] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelId = useId()
    const locked = disabled || options.length === 0

    const close = useCallback(() => setOpen(false), [])
    useCloseOnOutsidePointer(rootRef, open, close)

    const all = options.map((o) => o.value)
    const cleared = selectAll && clearing && open
    const allChecked = selectAll && values.length === 0 && !cleared // 전체: 모두 체크된 모양

    const toggle = (value: string) => {
        const base = allChecked ? all : values // 전체에서 하나를 빼면 나머지를 고른 것
        const next = base.includes(value) ? base.filter((v) => v !== value) : [...base, value]
        // 후보 순서로 맞춤(같은 선택이면 같은 주소와 쿼리 키)
        const ordered = all.filter((v) => next.includes(v))
        // 마지막 하나를 빼면 빈 칸 모양으로 둠(바로 전체로 다시 체크되면 헷갈려서)
        setClearing(ordered.length === 0)
        onChange(selectAll && ordered.length === all.length ? [] : ordered)
    }

    const toggleAll = () => {
        setClearing(allChecked)
        if (!allChecked) onChange([])
    }

    return (
        <div
            ref={rootRef}
            className={`relative shrink-0 ${className}`}
            onKeyDown={(e) => {
                if (e.key === 'Escape' && open) {
                    setOpen(false)
                    triggerRef.current?.focus()
                }
            }}
            // Tab으로 밖에 나가면 닫음(바깥 클릭은 위 effect)
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                disabled={locked}
                aria-expanded={open}
                aria-controls={panelId}
                onClick={() => {
                    setOpen((v) => !v)
                    setClearing(false)
                }}
                className={`flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border border-border-input pr-3 pl-3.5 text-left focus-visible:border-primary focus-visible:outline-none disabled:cursor-default ${
                    locked ? 'bg-surface-readonly' : 'bg-white'
                } ${open ? 'border-primary' : ''}`}
            >
                {LeadingIcon && <LeadingIcon size={16} aria-hidden className="shrink-0 text-text-secondary" />}
                <span className="flex min-w-0 flex-1 gap-2 text-body whitespace-nowrap text-text">
                    {/* 제목은 굵게, 값은 보통(Select와 같음) */}
                    <span className="text-body-strong text-text-secondary">{label}</span>
                    {' '}
                    {/* 화면 읽기 이름을 띄어 읽게 하는 공백 */}
                    <span className="truncate">{summary(values, options, emptyLabel)}</span>
                </span>
                {/* 잠기면 화살표를 숨김(열리지 않는 칸으로 보이게) */}
                {!locked && <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />}
            </button>
            {open && (
                <div
                    id={panelId}
                    role="group"
                    aria-label={label}
                    className={DROPDOWN_PANEL}
                >
                    {selectAll && (
                        // 일부만 골랐으면 '-' 모양(indeterminate). 누르면 모두 고름. 후보가 많아 스크롤해도 위에 남게 고정
                        <label className={`${DROPDOWN_ROW} sticky -top-1 z-1 border-b border-divider bg-white hover:bg-surface-subtle`}>
                            <input
                                type="checkbox"
                                checked={allChecked}
                                ref={(el) => {
                                    if (el) el.indeterminate = !allChecked && values.length > 0
                                }}
                                onChange={toggleAll}
                                className="size-4 shrink-0 cursor-pointer accent-primary"
                            />
                            전체
                        </label>
                    )}
                    {options.map((o) => (
                        <label key={o.value} className={`${DROPDOWN_ROW} hover:bg-surface-subtle`}>
                            <input
                                type="checkbox"
                                checked={allChecked || (!cleared && values.includes(o.value))}
                                onChange={() => toggle(o.value)}
                                className="size-4 shrink-0 cursor-pointer accent-primary"
                            />
                            {o.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    )
}

// 닫힌 칸 글자. 여럿이면 '첫 이름 외 n', 후보에 없는 값은 코드 그대로
function summary(values: readonly string[], options: readonly SelectOption[], emptyLabel: string) {
    if (values.length === 0) return emptyLabel
    const first = options.find((o) => o.value === values[0])?.label ?? values[0]
    return values.length === 1 ? first : `${first} 외 ${values.length - 1}`
}
