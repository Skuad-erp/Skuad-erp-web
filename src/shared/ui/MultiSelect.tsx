// 필터 줄 선택칸(여러 개 고르기). 누를 때마다 바로 적용, 아무것도 안 고르면 '전체'
// selectAll이면 맨 위 '전체' 체크(12/20): 전체는 모두 체크된 모양이라 한두 개만 빼기 쉬움. 값은 그대로 빈 배열(파라미터 생략)
// searchable이면 맨 위 검색칸(12/20, Select와 같음). 거른 뒤에도 체크는 전체 후보 기준
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconChevronDown } from '@tabler/icons-react'
import { DropdownSearch } from './DropdownSearch'
import { DROPDOWN_PANEL, DROPDOWN_ROW, DROPDOWN_SEARCH_BAR, matchesQuery, noMatchText, useCloseOnOutsidePointer } from './dropdown'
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
    // selectAll과 같이 씀. 빈 배열일 때 서버가 거는 값이 전체가 아니면 그 값(주문 상태는 취소를 빼고 줌)
    // 이 값이 체크된 모양으로 열리고, '전체'는 모든 값을 보냄
    defaultValues?: readonly string[]
    searchable?: boolean // 맨 위 검색칸(이름이나 코드 일부로 거름)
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
    defaultValues,
    searchable = false,
    className = '',
}: MultiSelectProps) {
    const [open, setOpen] = useState(false)
    // '전체'를 풀어 모두 빈 칸인 때. 값은 빈 배열(기본)이라 닫으면 다시 기본 모양
    const [clearing, setClearing] = useState(false)
    const [query, setQuery] = useState('')
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const searchRef = useRef<HTMLInputElement>(null)
    const panelId = useId()
    const locked = disabled || options.length === 0

    const close = useCallback(() => setOpen(false), [])
    useCloseOnOutsidePointer(rootRef, open, close)
    // 펼치면 커서를 검색칸으로
    useEffect(() => {
        if (open && searchable) searchRef.current?.focus()
    }, [open, searchable])

    const all = options.map((o) => o.value)
    const q = query.trim().toLowerCase()
    const shown = q ? options.filter((o) => matchesQuery(o, q)) : options
    // 거르는 동안 '전체' 줄은 숨김(전체 체크가 보이는 몇 개만인지 모두인지 헷갈려서)
    const showAll = selectAll && !q
    // 펼친 채 뒤로 가면 값이 다시 생김. 그때는 빈 칸이 아니라 그 값대로
    const cleared = selectAll && clearing && open && values.length === 0
    // 체크된 모양. selectAll은 값이 비었으면 기본 값(안 주면 전체)이 체크된 것
    const defaults = defaultValues ?? all
    const checked = cleared ? [] : selectAll && values.length === 0 ? defaults : values
    const allChecked = selectAll && all.every((v) => checked.includes(v))

    // 기본과 같은 선택은 빈 배열로. 이미 빈 배열이면 안 보냄(같은 주소가 기록에 쌓이지 않게)
    const send = (next: string[]) => {
        const isDefault = selectAll && next.length === defaults.length && defaults.every((v) => next.includes(v))
        const value = isDefault ? [] : next
        if (value.length > 0 || values.length > 0) onChange(value)
    }

    const toggle = (value: string) => {
        const next = checked.includes(value) ? checked.filter((v) => v !== value) : [...checked, value]
        // 후보 순서로 맞춤(같은 선택이면 같은 주소와 쿼리 키)
        const ordered = all.filter((v) => next.includes(v))
        // 마지막 하나를 빼면 빈 칸 모양으로 둠(바로 기본으로 다시 체크되면 헷갈려서)
        setClearing(ordered.length === 0)
        send(ordered)
    }

    const toggleAll = () => {
        setClearing(allChecked)
        send(allChecked ? [] : all)
    }

    // Tab으로 옮긴 칸이 위 고정 줄(검색칸, '전체')에 가리지 않게 그 높이만큼 scroll-pt
    const scrollPad = searchable ? (showAll ? 'scroll-pt-21' : 'scroll-pt-12') : showAll ? 'scroll-pt-10' : ''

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
                    setQuery('')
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
                    <span className="truncate">{defaultValues && allChecked ? '전체' : summary(values, options, emptyLabel)}</span>
                </span>
                {/* 잠기면 화살표를 숨김(열리지 않는 칸으로 보이게) */}
                {!locked && <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />}
            </button>
            {open && (
                <div
                    id={panelId}
                    role="group"
                    aria-label={label}
                    className={`${DROPDOWN_PANEL} ${scrollPad}`}
                >
                    {(searchable || showAll) && (
                        // 검색칸과 '전체'는 후보가 많아 스크롤해도 위에 남게 고정
                        <div className={DROPDOWN_SEARCH_BAR}>
                            {searchable && (
                                <div className="px-2 py-1.5">
                                    <DropdownSearch
                                        ref={searchRef}
                                        aria-label={`${label} 검색`}
                                        value={query}
                                        placeholder={`${label} 검색`}
                                        onChange={(e) => setQuery(e.target.value)}
                                    />
                                </div>
                            )}
                            {showAll && (
                                // 일부만 골랐으면 '-' 모양(indeterminate). 누르면 모두 고름
                                <label className={`${DROPDOWN_ROW} hover:bg-surface-subtle`}>
                                    <input
                                        type="checkbox"
                                        checked={allChecked}
                                        ref={(el) => {
                                            if (el) el.indeterminate = !allChecked && checked.length > 0
                                        }}
                                        onChange={toggleAll}
                                        className="size-4 shrink-0 cursor-pointer accent-primary"
                                    />
                                    전체
                                </label>
                            )}
                        </div>
                    )}
                    {shown.map((o) => (
                        <label key={o.value} className={`${DROPDOWN_ROW} hover:bg-surface-subtle`}>
                            <input
                                type="checkbox"
                                checked={checked.includes(o.value)}
                                onChange={() => toggle(o.value)}
                                className="size-4 shrink-0 cursor-pointer accent-primary"
                            />
                            {o.label}
                        </label>
                    ))}
                    {shown.length === 0 && <p className="px-3 py-2 text-body text-text-secondary">{noMatchText(label)}</p>}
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
