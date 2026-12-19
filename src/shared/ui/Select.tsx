// 필터 줄 선택칸(하나 고르기). 기본 select 목록은 글꼴과 색을 못 바꿔서 listbox로 직접 그림
// 후보에 tone이 있으면 표의 상태 열과 같은 색 점을 붙임
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconCheck, IconChevronDown } from '@tabler/icons-react'
import { DROPDOWN_PANEL, DROPDOWN_ROW, DROPDOWN_ROW_ACTIVE, useCloseOnOutsidePointer } from './dropdown'
import { StatusDot, type StatusTone } from './StatusDot'

export type SelectOption<V extends string = string> = { value: V; label: string; tone?: StatusTone }

type SelectProps<V extends string> = {
    label: string // 칸 안 앞 글자이자 목록 이름
    icon?: Icon // 앞 아이콘
    value: V | undefined // 없으면 '전체'
    options: readonly SelectOption<V>[]
    onChange: (value: V | undefined) => void // '전체'를 고르면 undefined
    className?: string // 너비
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

    // 맨 위는 '전체'. 후보에 없는 값은 useListParams가 이미 걸러서 옴
    const rows: readonly { value: V | undefined; label: string; tone?: StatusTone }[] = [{ value: undefined, label: '전체' }, ...options]
    const hasTones = options.some((o) => o.tone)
    const selectedIndex = Math.max(0, rows.findIndex((row) => row.value === value))
    // 펼친 사이 후보가 줄면 가리키던 줄이 없어져 Enter에서 예외가 남. 읽을 때 범위 안으로 맞춤
    const active = Math.min(pointed, rows.length - 1)
    const rowId = (index: number) => `${listId}-${index}`

    // 펼치면 포커스를 목록으로. 가리키는 줄은 aria-activedescendant로 읽어 줌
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
                    {/* 제목은 흐리게, 고른 값은 굵게('전체'는 보통). 어떤 필터가 걸렸는지 한눈에 보이게 */}
                    <span className="text-text-secondary">{label}</span>
                    {' '}
                    {/* 화면 읽기 이름을 띄어 읽게 하는 공백(flex 안이라 화면엔 안 보임) */}
                    {/* 고른 값에 색이 있으면 닫힌 칸에도 점 */}
                    {rows[selectedIndex].tone ? (
                        <StatusDot tone={rows[selectedIndex].tone} strong={selectedIndex > 0}>
                            {rows[selectedIndex].label}
                        </StatusDot>
                    ) : (
                        <span className={`truncate ${selectedIndex > 0 ? 'text-body-strong' : ''}`}>{rows[selectedIndex].label}</span>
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
                                // 점이 없는 줄은 점 자리를 비워 글자 시작을 맞춤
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
