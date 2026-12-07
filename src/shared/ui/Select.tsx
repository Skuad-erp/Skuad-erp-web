// 필터 줄 선택칸(하나 고르기) — Figma 00 Select(306:1772). "이름  값" 한 줄, 값이 없으면 '전체', 오른쪽 chevron 14
// 보이는 칸 위에 투명한 기본 <select>를 겹쳐 둠 — 펼침 목록 · 키보드 · 화면 읽기는 브라우저 것을 그대로 쓰고, 모양만 Figma대로
import type { Icon } from '@tabler/icons-react'
import { IconChevronDown } from '@tabler/icons-react'

export type SelectOption<V extends string = string> = { value: V; label: string }

type SelectProps<V extends string> = {
    label: string // 칸 안 앞 글자 + 화면 읽기 이름(예: '상태')
    icon?: Icon // 앞 아이콘 16(IV-01 상태는 circle-check)
    value: V | undefined // 없으면 '전체'
    options: readonly SelectOption<V>[]
    onChange: (value: V | undefined) => void // '전체'를 고르면 undefined
    className?: string // 너비(Figma 필터 줄 160 · 200)
}

export function Select<V extends string>({ label, icon: LeadingIcon, value, options, onChange, className = '' }: SelectProps<V>) {
    const selected = options.find((o) => o.value === value)

    return (
        <div
            className={`relative flex h-10 shrink-0 items-center gap-2 rounded-md border border-border-input bg-white pr-3 pl-3.5 focus-within:border-primary ${className}`}
        >
            {LeadingIcon && <LeadingIcon size={16} aria-hidden className="shrink-0 text-text-secondary" />}
            <span aria-hidden className="flex min-w-0 flex-1 gap-2 text-body whitespace-nowrap text-text">
                <span>{label}</span>
                <span className="truncate">{selected?.label ?? '전체'}</span>
            </span>
            <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />
            <select
                aria-label={label}
                value={selected?.value ?? ''}
                onChange={(e) => onChange(options.find((o) => o.value === e.target.value)?.value)}
                className="absolute inset-0 cursor-pointer appearance-none opacity-0"
            >
                <option value="">전체</option>
                {options.map((o) => (
                    <option key={o.value} value={o.value}>
                        {o.label}
                    </option>
                ))}
            </select>
        </div>
    )
}
