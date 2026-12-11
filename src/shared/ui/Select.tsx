// 필터 줄 선택칸(하나 고르기) — Figma 00 Select(306:1772). "이름  값" 한 줄, 값이 없으면 '전체', 오른쪽 chevron 14.
// 펼친 목록도 직접 그림(WAI-ARIA listbox) — 브라우저 기본 <select> 목록은 글꼴 · 색 · 선택 줄(파란 바탕)을 바꿀 수 없어
// 화면과 따로 놀았음(12/7). 펼친 모양은 MultiSelect와 같은 상자(dropdown.ts), 고른 줄에 체크 표시.
// 후보에 tone이 있으면(상태 필터) 줄 앞에 표의 상태 열과 같은 색 점 — 목록에서 고를 값이 표에서 어떻게 보이는지 바로 알게.
// 닫힌 칸도 고른 값 앞에 같은 점(12/8, 박성현 결정 — Figma 닫힌 칸에는 점 없음)
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { DROPDOWN_PANEL, DROPDOWN_ROW, DROPDOWN_ROW_ACTIVE, useCloseOnOutsidePointer } from './dropdown'
import { StatusDot, type StatusTone } from './StatusDot'

export type SelectOption<V extends string = string> = { value: V; label: string; tone?: StatusTone }

type SelectProps<V extends string> = {
    label: string // 칸 안 앞 글자 + 펼침 목록 이름(예: '상태')
    icon?: Icon // 앞 아이콘 16(IV-01 상태는 circle-check)
    value: V | undefined // 없으면 '전체'
    options: readonly SelectOption<V>[]
    onChange: (value: V | undefined) => void // '전체'를 고르면 undefined
    className?: string // 너비(Figma 필터 줄 160 · 200)
}

export function Select<V extends string>({ label, icon: LeadingIcon, value, options, onChange, className = '' }: SelectProps<V>) {
    const [open, setOpen] = useState(false)
    const [pointed, setActive] = useState(0) // 키보드, 마우스로 가리킨 줄(읽을 때는 아래 active)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const listRef = useRef<HTMLUListElement>(null)
    const listId = useId()
    const close = useCallback(() => setOpen(false), [])
    useCloseOnOutsidePointer(rootRef, open, close)

    // 줄 = '전체'(값 없음) + 후보. 후보에 없는 값(주소를 손으로 고침)은 useListParams가 이미 걸러 '전체'로 옴
    const rows: readonly { value: V | undefined; label: string; tone?: StatusTone }[] = [{ value: undefined, label: '전체' }, ...options]
    const hasTones = options.some((o) => o.tone)
    const selectedIndex = Math.max(0, rows.findIndex((row) => row.value === value))
    // 가리키는 줄은 늘 지금 후보 안으로: 펼친 사이 후보가 줄면(선택지를 받기 전 임시 후보 → 받은 목록) 가리키던 줄이 없어져
    // Enter가 없는 줄을 고르다 예외가 남(PR #82 리뷰). effect로 상태를 고치지 않고 읽을 때 맞춤('전체' 줄이 있어 rows는 1줄 이상)
    const active = Math.min(pointed, rows.length - 1)
    const rowId = (index: number) => `${listId}-${index}`

    // 펼치면 커서를 목록으로 — 위아래 · Enter · Esc를 목록이 받음(aria-activedescendant로 가리키는 줄을 읽어 줌)
    useEffect(() => {
        if (open) listRef.current?.focus()
    }, [open])
    // 키보드로 가리킨 줄이 상자 밖이면 보이게 스크롤
    useEffect(() => {
        if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
    }, [open, active, listId])

    const openList = () => {
        setActive(selectedIndex) // 고른 줄에서 시작
        setOpen(true)
    }
    const choose = (index: number) => {
        setOpen(false)
        triggerRef.current?.focus()
        if (rows[index].value !== value) onChange(rows[index].value)
    }

    const onListKeyDown = (e: KeyboardEvent) => {
        const last = rows.length - 1
        if (e.key === 'ArrowDown') setActive(Math.min(active + 1, last))
        else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, 0))
        else if (e.key === 'Home') setActive(0)
        else if (e.key === 'End') setActive(last)
        else if (e.key === 'Enter' || e.key === ' ') choose(active)
        else if (e.key === 'Escape') {
            setOpen(false)
            triggerRef.current?.focus()
        } else return // Tab 등은 브라우저 기본(밖으로 나가면 아래 onBlur가 닫음)
        e.preventDefault()
    }

    return (
        <div
            ref={rootRef}
            className={`relative shrink-0 ${className}`}
            onBlur={(e) => {
                if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
            }}
        >
            <button
                ref={triggerRef}
                type="button"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                onClick={() => (open ? setOpen(false) : openList())}
                onKeyDown={(e) => {
                    // 닫힌 칸에서 위아래 화살표로도 펼침(기본 <select>와 같게)
                    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault()
                        openList()
                    }
                }}
                className={`flex h-10 w-full cursor-pointer items-center gap-2 rounded-md border bg-white pr-3 pl-3.5 text-left focus-visible:border-primary focus-visible:outline-none ${
                    open ? 'border-primary' : 'border-border-input'
                }`}
            >
                {LeadingIcon && <LeadingIcon size={16} aria-hidden className="shrink-0 text-text-secondary" />}
                <span className="flex min-w-0 flex-1 gap-2 text-body whitespace-nowrap text-text">
                    <span>{label}</span>
                    {' '}
                    {/* 화면 읽기 이름이 '상태 전체'로 띄어 읽히게 — flex 안 공백 글자는 화면에 안 그려짐(간격은 gap-2) */}
                    {/* 고른 값에 색이 있으면 닫힌 칸에도 같은 점 — 지금 어떤 상태로 거른 목록인지 표의 상태 열과 같은 모양으로(12/8) */}
                    {rows[selectedIndex].tone ? (
                        <StatusDot tone={rows[selectedIndex].tone}>{rows[selectedIndex].label}</StatusDot>
                    ) : (
                        <span className="truncate">{rows[selectedIndex].label}</span>
                    )}
                </span>
                <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />
            </button>
            {open && (
                <ul
                    ref={listRef}
                    id={listId}
                    role="listbox"
                    aria-label={label}
                    tabIndex={-1}
                    aria-activedescendant={rowId(active)}
                    onKeyDown={onListKeyDown}
                    className={`${DROPDOWN_PANEL} focus:outline-none`}
                >
                    {rows.map((row, index) => (
                        <li
                            key={row.value ?? ''}
                            id={rowId(index)}
                            role="option"
                            aria-selected={index === selectedIndex}
                            onClick={() => choose(index)}
                            onMouseMove={() => setActive(index)}
                            className={`${DROPDOWN_ROW} ${index === active ? DROPDOWN_ROW_ACTIVE : ''}`}
                        >
                            {row.tone ? (
                                <StatusDot tone={row.tone}>{row.label}</StatusDot>
                            ) : hasTones ? (
                                // '전체'처럼 점이 없는 줄 — 점 자리를 비워 글자 시작을 다른 줄과 맞춤(StatusDot과 같은 8 + 6)
                                <span className="inline-flex items-center gap-1.5">
                                    <span aria-hidden className="size-2 shrink-0" />
                                    {row.label}
                                </span>
                            ) : (
                                row.label
                            )}
                            {index === selectedIndex && <IconCheck size={16} aria-hidden className="ml-auto shrink-0 text-primary" />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}
