// 필터 줄 선택칸(여러 개 고르기) — 닫힌 모양은 Select와 같음(Figma 00 Select 306:1772, IV-01 창고 필터).
// 펼친 모양은 Figma에 없어 부품 검색 펼침(448:2990)의 상자 모양(흰 바탕 · color/divider · 모서리 8 · 그림자)에
// 체크 상자 줄을 둠. 누를 때마다 바로 적용(Select와 같음) — 아무것도 안 고르면 '전체'
import { useEffect, useId, useRef, useState } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconChevronDown } from '@tabler/icons-react'
import type { SelectOption } from './Select'

type MultiSelectProps = {
    label: string // 칸 안 앞 글자 + 펼침 목록 이름(예: '창고')
    icon?: Icon // 앞 아이콘 16(IV-01 창고는 building-warehouse)
    values: readonly string[] // 고른 값 — 비었으면 '전체'
    options: readonly SelectOption[] // 후보가 API에서 옴(창고 선택 목록)
    onChange: (values: string[]) => void // 후보 순서대로
    disabled?: boolean // 고정(지점 사용자는 자기 지점 창고) — 후보가 아직 없을 때도 잠금
    className?: string // 너비(Figma 필터 줄 200)
}

export function MultiSelect({ label, icon: LeadingIcon, values, options, onChange, disabled = false, className = '' }: MultiSelectProps) {
    const [open, setOpen] = useState(false)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const panelId = useId()
    const locked = disabled || options.length === 0

    // 바깥을 누르면 닫음 — 펼친 동안만 듣기
    useEffect(() => {
        if (!open) return
        const close = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
        }
        document.addEventListener('pointerdown', close)
        return () => document.removeEventListener('pointerdown', close)
    }, [open])

    const toggle = (value: string) => {
        const next = values.includes(value) ? values.filter((v) => v !== value) : [...values, value]
        // 후보 순서로 맞춤 — 같은 선택이 늘 같은 주소 · 쿼리 키가 되게
        onChange(options.map((o) => o.value).filter((v) => next.includes(v)))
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
                onClick={() => setOpen((v) => !v)}
                className={`flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border border-border-input pr-3 pl-3.5 text-left focus-visible:border-primary focus-visible:outline-none disabled:cursor-default ${
                    locked ? 'bg-surface-readonly' : 'bg-white'
                } ${open ? 'border-primary' : ''}`}
            >
                {LeadingIcon && <LeadingIcon size={16} aria-hidden className="shrink-0 text-text-secondary" />}
                <span className="flex min-w-0 flex-1 gap-2 text-body whitespace-nowrap text-text">
                    <span>{label}</span>
                    <span className="truncate">{summary(values, options)}</span>
                </span>
                {/* 잠기면(지점 고정) 펼침 화살표를 숨김 — 눌러도 열리지 않는 칸으로 보이게 */}
                {!locked && <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />}
            </button>
            {open && (
                <div
                    id={panelId}
                    role="group"
                    aria-label={label}
                    className="absolute top-full left-0 z-10 mt-1 max-h-72 w-max max-w-80 min-w-full overflow-y-auto rounded-lg border border-divider bg-white py-1 shadow-dropdown"
                >
                    {options.map((o) => (
                        <label key={o.value} className="flex h-9 cursor-pointer items-center gap-2 px-3 text-body whitespace-nowrap text-text hover:bg-surface-subtle">
                            <input type="checkbox" checked={values.includes(o.value)} onChange={() => toggle(o.value)} className="size-4 shrink-0 cursor-pointer accent-primary" />
                            {o.label}
                        </label>
                    ))}
                </div>
            )}
        </div>
    )
}

// 닫힌 칸에 보이는 값 — 없으면 '전체', 하나면 그 이름, 여럿이면 '첫 이름 외 n'(Figma에 여러 개 고른 모양이 없어 정함)
// 후보에 없는 값(주소를 손으로 고침)은 코드 그대로
function summary(values: readonly string[], options: readonly SelectOption[]) {
    if (values.length === 0) return '전체'
    const first = options.find((o) => o.value === values[0])?.label ?? values[0]
    return values.length === 1 ? first : `${first} 외 ${values.length - 1}`
}
