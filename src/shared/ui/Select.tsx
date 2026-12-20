// 필터 줄 선택칸(하나 고르기). 기본 select 목록은 글꼴과 색을 못 바꿔서 listbox로 직접 그림
// 후보에 tone이 있으면 표의 상태 열과 같은 색 점을 붙임
// searchable이면 펼친 상자 위에 검색칸(12/20). 지점처럼 후보가 많아 스크롤로 찾기 힘든 칸
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import type { Icon } from '@tabler/icons-react'
import { IconCheck, IconChevronDown, IconSearch } from '@tabler/icons-react'
import { DROPDOWN_PANEL, DROPDOWN_ROW, DROPDOWN_ROW_ACTIVE, useCloseOnOutsidePointer } from './dropdown'
import { StatusDot, type StatusTone } from './StatusDot'

export type SelectOption<V extends string = string> = { value: V; label: string; tone?: StatusTone }

type SelectProps<V extends string> = {
    label: string // 칸 안 앞 글자이자 목록 이름
    icon?: Icon // 앞 아이콘
    value: V | undefined // 없으면 '전체'
    options: readonly SelectOption<V>[]
    onChange: (value: V | undefined) => void // '전체'를 고르면 undefined
    searchable?: boolean // 펼친 상자 위 검색칸(이름이나 코드 일부로 거름)
    className?: string // 너비
}

export function Select<V extends string>({
    label,
    icon: LeadingIcon,
    value,
    options,
    onChange,
    searchable = false,
    className = '',
}: SelectProps<V>) {
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('')
    const searchRef = useRef<HTMLInputElement>(null)
    const [pointed, setActive] = useState(0) // 키보드, 마우스로 가리킨 줄(읽을 때는 아래 active)
    const rootRef = useRef<HTMLDivElement>(null)
    const triggerRef = useRef<HTMLButtonElement>(null)
    const listRef = useRef<HTMLUListElement>(null)
    const listId = useId()
    const close = useCallback(() => setOpen(false), [])
    useCloseOnOutsidePointer(rootRef, open, close)

    // 맨 위는 '전체'. 후보에 없는 값은 useListParams가 이미 걸러서 옴
    const allRows: readonly { value: V | undefined; label: string; tone?: StatusTone }[] = [{ value: undefined, label: '전체' }, ...options]
    const hasTones = options.some((o) => o.tone)
    const selected = allRows[Math.max(0, allRows.findIndex((row) => row.value === value))]
    // 검색어가 있으면 이름이나 코드에 그 글자가 든 후보만. '전체'는 검색어를 지우면 다시 보임
    const q = query.trim().toLowerCase()
    const rows = q
        ? allRows.filter((row) => row.value !== undefined && (row.label.toLowerCase().includes(q) || row.value.toLowerCase().includes(q)))
        : allRows
    const selectedIndex = rows.indexOf(selected)
    // 펼친 사이 후보가 줄면 가리키던 줄이 없어져 Enter에서 예외가 남. 읽을 때 범위 안으로 맞춤
    const active = Math.min(pointed, rows.length - 1)
    const rowId = (index: number) => `${listId}-${index}`

    // 펼치면 포커스를 목록(검색칸이 있으면 검색칸)으로. 가리키는 줄은 aria-activedescendant로 읽어 줌
    useEffect(() => {
        if (open) (searchable ? searchRef : listRef).current?.focus()
    }, [open, searchable])
    // 키보드로 가리킨 줄이 상자 밖이면 보이게 스크롤
    useEffect(() => {
        if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' })
    }, [open, active, listId])

    const openList = () => {
        setQuery('') // 열 때마다 검색어는 비우고 전체 후보에서 시작
        setActive(allRows.indexOf(selected)) // 고른 줄에서 시작
        setOpen(true)
    }
    const choose = (index: number) => {
        const row = rows[index]
        if (!row) return // 검색 결과가 없을 때 Enter
        setOpen(false)
        triggerRef.current?.focus()
        if (row.value !== value) onChange(row.value)
    }

    const onListKeyDown = (e: KeyboardEvent) => {
        // 한글 조합 중의 Enter, 화살표는 조합을 끝내는 키라 무시
        if (e.nativeEvent.isComposing) return
        const last = rows.length - 1
        if (e.key === 'ArrowDown') setActive(Math.min(active + 1, last))
        else if (e.key === 'ArrowUp') setActive(Math.max(active - 1, 0))
        // 검색칸에서는 Home, End, 스페이스가 글자 입력에 쓰여서 넘김
        else if (e.key === 'Home' && !searchable) setActive(0)
        else if (e.key === 'End' && !searchable) setActive(last)
        else if (e.key === 'Enter' || (e.key === ' ' && !searchable)) choose(active)
        else if (e.key === 'Escape') {
            setOpen(false)
            triggerRef.current?.focus()
        } else return // Tab 등은 브라우저 기본(밖으로 나가면 아래 onBlur가 닫음)
        e.preventDefault()
    }

    const items = rows.map((row, index) => (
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
    ))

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
                    {/* 제목은 굵게, 값은 보통. '전체'일 때도 제목과 값이 구분되게 */}
                    <span className="text-body-strong text-text-secondary">{label}</span>
                    {' '}
                    {/* 화면 읽기 이름을 띄어 읽게 하는 공백(flex 안이라 화면엔 안 보임) */}
                    {/* 고른 값에 색이 있으면 닫힌 칸에도 점 */}
                    {selected.tone ? (
                        <StatusDot tone={selected.tone}>{selected.label}</StatusDot>
                    ) : (
                        <span className="truncate">{selected.label}</span>
                    )}
                </span>
                <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />
            </button>
            {open && !searchable && (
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
                    {items}
                </ul>
            )}
            {open && searchable && (
                // 화살표로 가리킨 줄이 위 검색칸에 가리지 않게 scroll-pt
                <div className={`${DROPDOWN_PANEL} scroll-pt-12`}>
                    {/* 스크롤해도 위에 남게 고정. 커서는 검색칸에 두고 위아래 화살표로 줄을 가리킴 */}
                    <div className="sticky -top-1 z-1 border-b border-divider bg-white px-2 py-1.5">
                        <div
                            className="flex h-8 items-center gap-2 rounded-md border border-border-input px-2.5 focus-within:border-primary"
                        >
                            <IconSearch size={16} aria-hidden className="shrink-0 text-border-input" />
                            <input
                                ref={searchRef}
                                type="text"
                                role="combobox"
                                aria-label={`${label} 검색`}
                                aria-autocomplete="list"
                                aria-expanded
                                aria-controls={listId}
                                aria-activedescendant={active >= 0 ? rowId(active) : undefined}
                                autoComplete="off"
                                value={query}
                                placeholder={`${label} 검색`}
                                onChange={(e) => {
                                    setQuery(e.target.value)
                                    setActive(0)
                                }}
                                onKeyDown={onListKeyDown}
                                // w-0: 검색칸 기본 너비가 상자를 넓히지 않게(상자 너비는 후보 글자 폭)
                                className="w-0 min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint"
                            />
                        </div>
                    </div>
                    {/* 줄을 눌러도 커서가 검색칸에 남게 */}
                    <ul id={listId} role="listbox" aria-label={label} onMouseDown={(e) => e.preventDefault()}>
                        {items}
                    </ul>
                    {rows.length === 0 && <p className="px-3 py-2 text-body text-text-secondary">일치하는 {label}이 없습니다</p>}
                </div>
            )}
        </div>
    )
}
