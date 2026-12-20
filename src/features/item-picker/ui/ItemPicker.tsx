// 부품 검색 상자. 등록 양식의 품목 줄에서 활성 부품 하나를 고름(SO-05, PO-02, IV-02)
// combobox: ↑↓로 가리키고 Enter로 고름, Esc는 닫고 원래 값으로. 입력을 멈추고 300ms 뒤 검색
import { useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { IconCheck, IconChevronDown, IconSearch } from '@tabler/icons-react'
import { useItemSearch, type ItemRow } from '@/shared/api'
import { DROPDOWN_ROW_ACTIVE, DROPDOWN_SURFACE } from '@/shared/ui'

const DEBOUNCE_MS = 300
// 목록 높이. 최대는 전에 쓰던 max-h-80(320), 최소는 줄 3개(줄 하나 최소 44)
const LIST_MAX = 320
const LIST_MIN = 132
// 아래에 줄 5개가 들어가면 조금 줄여서라도 아래로(위로 펼치면 위 칸을 가려서)
const DOWN_ENOUGH = 220
// 상자에서 목록 말고 차지하는 높이(칸과의 틈, 테두리, '검색 결과 N건' 줄, 아래 여백)와 본문 끝과의 여유
const PANEL_CHROME = 52

type Placement = { up: boolean; listMax: number }
// 같은 자리면 이전 값을 그대로 둠(열린 동안 스크롤마다 다시 그리지 않게)
const settle = (next: Placement) => (prev: Placement) => (prev.up === next.up && prev.listMax === next.listMax ? prev : next)

// 칸이 보이는 영역: 가장 가까운 스크롤 상자(본문 main, 모달 본문)와 창이 겹치는 곳
function visibleArea(el: HTMLElement) {
    for (let a = el.parentElement; a; a = a.parentElement) {
        if (!/(auto|scroll)/.test(getComputedStyle(a).overflowY)) continue
        const r = a.getBoundingClientRect()
        return { top: Math.max(0, r.top), bottom: Math.min(window.innerHeight, r.bottom) }
    }
    return { top: 0, bottom: window.innerHeight }
}

// 펼칠 자리. 아래가 줄 5개보다 좁고 위가 더 넓으면 위로, 목록 높이는 그쪽 남은 높이에 맞춤(12/21)
// 늘 아래로 펼치면 아래쪽 줄에서 상자가 본문 밖으로 나가 본문이 길어지고 스크롤 막대가 생겼음
function placeOf(box: HTMLElement): Placement {
    const r = box.getBoundingClientRect()
    const area = visibleArea(box)
    const below = area.bottom - r.bottom - PANEL_CHROME
    const above = r.top - area.top - PANEL_CHROME
    const up = below < DOWN_ENOUGH && above > below
    return { up, listMax: Math.min(LIST_MAX, Math.max(LIST_MIN, up ? above : below)) }
}

// 고른 부품. 단가는 고른 순간의 값이라 예상 금액에만 씀(확정은 서버)
export type PickedItem = Pick<ItemRow, 'sku' | 'name' | 'unit' | 'unitPrice'>
// 칸에 보여 줄 부품. IV-02가 미리 채우는 부품에는 단가가 없어 PickedItem보다 좁힘
export type ItemPickerValue = Pick<ItemRow, 'sku' | 'name'>

type ItemPickerProps = {
    value: ItemPickerValue | null // 이 줄에서 고른 부품, 없으면 null
    onChange: (item: PickedItem) => void
    // 다른 줄에 담은 SKU. 목록에서 빼지 않고 '담김'으로 막음(빼면 '검색 결과 N건'과 줄 수가 어긋나서)
    pickedSkus?: readonly string[]
    label?: string // 화면 읽기 이름(칸에 보이는 글자가 없어서)
    className?: string // 너비
    invalid?: boolean // 서버가 이 줄 부품을 거절했을 때 빨간 테두리
    ref?: Ref<HTMLInputElement> // 양식이 오류 칸으로 커서를 옮길 때 씀
}

export function ItemPicker({ value, onChange, pickedSkus = [], label = '부품 검색', className = '', invalid = false, ref }: ItemPickerProps) {
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('') // 입력칸 글자. 비어 있고 닫혀 있으면 고른 부품을 보여 줌
    const [keyword, setKeyword] = useState('') // 300ms 멈춘 뒤의 검색어(요청에 씀)
    const [active, setActive] = useState(0) // 키보드나 마우스로 가리키는 줄
    const listId = useId()
    const chosenId = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    const rootRef = useRef<HTMLDivElement>(null)
    const [placement, setPlacement] = useState<Placement>({ up: false, listMax: LIST_MAX })
    // 펼치는 순간 남은 높이를 잼. 열린 동안 본문을 굴리거나 창 크기가 바뀌면 아래 effect가 다시 잼
    const fit = () => {
        if (rootRef.current) setPlacement(settle(placeOf(rootRef.current)))
    }
    // 바깥 ref에도 같은 입력칸을 줌
    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, [])

    // 펼친 동안만 조회: 닫힌 칸까지 부르면 품목 수만큼 요청이 나감
    const search = useItemSearch(keyword, open)
    // 실패한 뒤 성공할 때까지 이전 검색어의 임시 목록을 숨김: 실패로 숨긴 목록이 되살아나 마우스로 골라졌었음
    // 임시 목록 함수는 데이터 없이 실패한 직전 검색을 몰라서 여기서 기억함
    const [recovering, setRecovering] = useState(false)
    if (search.isError && !recovering) setRecovering(true)
    else if (recovering && search.isSuccess && !search.isPlaceholderData) setRecovering(false)
    const hideStale = recovering && search.isPlaceholderData
    const rows = hideStale ? [] : (search.data?.items ?? [])
    // 0 아래로는 안 내려감: 결과 전에 ↓를 누르면 -1이 되어 결과가 와도 Enter가 못 고름
    const activeIndex = Math.max(0, Math.min(active, rows.length - 1))
    const rowId = (index: number) => `${listId}-${index}`
    // 실패 뒤 다시 불러오는 동안은 목록 대신 '불러오는 중': 거부된 결과를 고를 수 없게
    const hasList = open && rows.length > 0 && !search.isError
    // 보이는 목록이 지금 친 글자의 결과인지(디바운스나 새 결과를 기다리는 동안은 이전 목록)
    const fresh = query.trim() === keyword && !search.isPlaceholderData
    const isPickedElsewhere = (sku: string) => sku !== value?.sku && pickedSkus.includes(sku)

    // 글자가 바뀌면 300ms 타이머를 새로 걺. 정리 함수가 이전 타이머를 지움
    useEffect(() => {
        const next = query.trim()
        if (next === keyword) return
        const timer = window.setTimeout(() => setKeyword(next), DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [query, keyword])

    // 가리킨 줄이 안 보이면 스크롤(목록이 화면 아래로 넘치면 화면도 따라감)
    useEffect(() => {
        if (open && activeIndex >= 0) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
    }, [open, activeIndex, listId])

    // 새 결과가 오면 줄 위치가 바뀌어 목록 scrollTop만 다시 맞춤(scrollIntoView는 화면까지 움직여서)
    // search.data는 신호용 의존성
    useEffect(() => {
        const list = document.getElementById(listId)
        const row = document.getElementById(`${listId}-${activeIndex}`)
        if (!open || !list || !row) return
        // 화면 좌표끼리 비교: '검색 결과 N건' 줄 때문에 offsetTop은 기준이 달라짐
        const box = list.getBoundingClientRect()
        const line = row.getBoundingClientRect()
        if (line.top < box.top) list.scrollTop -= box.top - line.top
        else if (line.bottom > box.bottom) list.scrollTop += line.bottom - box.bottom
    }, [open, activeIndex, listId, search.data])

    // 열린 동안 다시 잼(12/21 PR #163 리뷰). 위로 펼친 뒤 본문을 굴리면 상자 위쪽이 본문 밖으로 잘렸음
    // 스크롤은 거품이 안 올라와 잡기 단계로 받음. 목록 자체의 스크롤은 칸이 안 움직여서 뺌
    useEffect(() => {
        if (!open) return
        const refit = (e: Event) => {
            const root = rootRef.current
            if (!root || (e.target instanceof Node && root.contains(e.target))) return
            setPlacement(settle(placeOf(root)))
        }
        window.addEventListener('scroll', refit, true)
        window.addEventListener('resize', refit)
        return () => {
            window.removeEventListener('scroll', refit, true)
            window.removeEventListener('resize', refit)
        }
    }, [open])

    // 고르지 않고 닫으면 친 글자를 버려 원래 부품이 다시 보임
    const close = () => {
        setOpen(false)
        setQuery('')
        setKeyword('')
    }
    const openList = () => {
        if (open) return
        setActive(0)
        fit()
        setOpen(true)
    }
    const choose = (index: number) => {
        const row = rows[index]
        if (!hasList || !row || isPickedElsewhere(row.sku)) return // 다른 줄에 담은 부품은 고를 수 없음
        close()
        if (row.sku !== value?.sku) onChange({ sku: row.sku, name: row.name, unit: row.unit, unitPrice: row.unitPrice })
    }

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        // 한글 조합 중의 Enter, 화살표는 조합을 끝내는 키라 무시
        if (e.nativeEvent.isComposing) return
        const last = rows.length - 1
        if (e.key === 'ArrowDown') {
            if (open) setActive(Math.min(activeIndex + 1, last))
            else openList()
        } else if (e.key === 'ArrowUp') {
            if (open) setActive(Math.max(activeIndex - 1, 0))
            else openList()
        } else if (e.key === 'Enter') {
            // 양식 안이라 Enter가 제출로 이어지지 않게 늘 막음. 실패 상태면 다시 시도
            // 목록이 이전 검색어 결과면 고르지 않고 바로 검색: 빨리 치고 Enter를 누르면 다른 부품이 골라졌었음
            if (open && search.isError && !search.isFetching) void search.refetch()
            else if (open && fresh) choose(activeIndex)
            else if (open) setKeyword(query.trim())
        } else if (e.key === 'Escape') {
            if (!open) return // 닫혀 있으면 바깥(모달 등)이 Esc를 받게 둠
            close()
        } else if (e.key === 'Tab') {
            // 다음 칸으로 가며 닫음. 실패 때는 [다시 시도]가 다음 커서 자리라 onBlur만으로는 안 닫혀서
            if (open) close()
            return
        } else return // 그 밖의 키는 입력칸 기본 동작
        e.preventDefault()
    }

    // 고른 부품은 닫혀 있고 친 글자가 없을 때만 입력칸 위에 겹쳐 그림(굵기와 크기를 나누려고)
    const showChosen = value !== null && !open && query === ''
    const count = search.data?.totalCount

    return (
        <div
            ref={rootRef}
            className={`relative ${className}`}
            onBlur={(e) => {
                // 커서가 상자 밖으로 나가면 닫음
                if (!e.currentTarget.contains(e.relatedTarget)) close()
            }}
        >
            <div
                className={`flex h-10 items-center gap-2.5 rounded-md border bg-white pr-3 pl-3 ${
                    invalid ? 'border-danger' : open ? 'border-primary' : 'border-border-input focus-within:border-primary'
                }`}
            >
                <IconSearch size={18} aria-hidden className="shrink-0 text-border-input" />
                <div className="relative min-w-0 flex-1">
                    <input
                        ref={inputRef}
                        type="text"
                        role="combobox"
                        aria-label={label}
                        aria-invalid={invalid || undefined}
                        aria-autocomplete="list"
                        aria-expanded={open}
                        aria-controls={hasList ? listId : undefined}
                        aria-activedescendant={hasList ? rowId(activeIndex) : undefined}
                        aria-describedby={value ? chosenId : undefined}
                        // 말줄임된 부품명과 SKU 전체를 마우스로 확인용. 겹친 표시는 pointer-events-none이라 툴팁이 뜸
                        title={value ? `${value.name} ${value.sku}` : undefined}
                        autoComplete="off"
                        value={query}
                        placeholder={showChosen ? '' : value ? `${value.name} ${value.sku}` : '부품명 · SKU 검색'}
                        onChange={(e) => {
                            setQuery(e.target.value)
                            setActive(0)
                            if (!open) fit()
                            setOpen(true)
                        }}
                        onClick={openList}
                        onKeyDown={onKeyDown}
                        className="w-full bg-transparent text-body text-text outline-none placeholder:text-text-hint"
                    />
                    {value && (
                        <span
                            id={chosenId}
                            className={`pointer-events-none absolute inset-0 flex items-center gap-2 whitespace-nowrap ${
                                showChosen ? '' : 'sr-only'
                            }`}
                        >
                            {/* 부품명이 먼저 말줄임되고 모자라면 SKU도 말줄임. SKU 최대 폭을 둬서 칸 밖으로 안 넘침 */}
                            <span className="truncate text-body-strong text-text">{value.name}</span>
                            <span className="max-w-[calc(100%-0.5rem)] shrink-0 truncate text-caption text-text-secondary">{value.sku}</span>
                        </span>
                    )}
                </div>
                <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />
            </div>

            {open && (
                // 누를 때 커서를 안 가져감: 입력칸에 커서가 남고 onBlur가 닫지 않음
                // 640 이상에서만 최소 폭 320: 좁은 칸에서 줄이 덜 접히고, 작은 창 모달에 가로 스크롤이 안 생기게
                <div
                    onMouseDown={(e) => e.preventDefault()}
                    className={`absolute left-0 z-10 w-full pb-2 sm:min-w-80 ${DROPDOWN_SURFACE} ${
                        placement.up ? 'bottom-full mb-1' : 'top-full mt-1'
                    }`}
                >
                    {search.isError && !search.isFetching ? (
                        // 조회 실패. Enter로도 다시 시도
                        <div className="flex items-center justify-between gap-2 px-3 pt-2">
                            <p role="alert" className="text-caption text-danger">
                                부품을 불러오지 못했습니다
                            </p>
                            <button
                                type="button"
                                onClick={() => void search.refetch()}
                                className="h-8 shrink-0 cursor-pointer rounded-md px-2 text-caption-strong text-primary"
                            >
                                다시 시도
                            </button>
                        </div>
                    ) : search.data && !search.isError && !hideStale ? (
                        <>
                            <p role="status" className="px-3 pt-2 pb-1 text-caption text-text-hint">
                                검색 결과 {count?.toLocaleString('ko-KR')}건
                            </p>
                            {rows.length === 0 ? (
                                <p className="px-3 py-2 text-body text-text-secondary">일치하는 부품이 없습니다</p>
                            ) : (
                                // tabIndex -1: 크롬은 스크롤 상자도 Tab 커서를 받아 상자 안에 머물러 안 닫혀서
                                <ul
                                    id={listId}
                                    role="listbox"
                                    aria-label="부품"
                                    tabIndex={-1}
                                    style={{ maxHeight: placement.listMax }}
                                    className="overflow-y-auto"
                                >
                                    {rows.map((row, index) => {
                                        const disabled = isPickedElsewhere(row.sku)
                                        const selected = row.sku === value?.sku
                                        return (
                                            <li
                                                key={row.sku}
                                                id={rowId(index)}
                                                role="option"
                                                aria-selected={selected}
                                                aria-disabled={disabled || undefined}
                                                onClick={() => choose(index)}
                                                onMouseMove={() => setActive(index)}
                                                className={`flex min-h-11 items-center gap-2 px-3 py-1.5 ${
                                                    disabled ? 'cursor-not-allowed' : 'cursor-pointer'
                                                } ${index === activeIndex ? DROPDOWN_ROW_ACTIVE : ''}`}
                                            >
                                                {/* 말줄임 대신 줄바꿈: 앞부분이 같은 긴 이름도 고르기 전에 끝까지 보이게 */}
                                                <span className="flex min-w-0 flex-1 flex-col">
                                                    <span className={`wrap-anywhere text-body ${disabled ? 'text-text-hint' : 'text-text'}`}>
                                                        {row.name}
                                                    </span>
                                                    <span className={`wrap-anywhere text-caption ${disabled ? 'text-text-hint' : 'text-text-secondary'}`}>
                                                        {row.sku}
                                                    </span>
                                                </span>
                                                {/* 다른 줄에 담은 부품은 회색 + '담김' */}
                                                {disabled && <span className="shrink-0 text-caption-strong text-text-hint">담김</span>}
                                                <span className={`shrink-0 text-caption ${disabled ? 'text-text-hint' : 'text-text-secondary'}`}>
                                                    {row.unit}
                                                </span>
                                                {selected && <IconCheck size={16} aria-hidden className="shrink-0 text-primary" />}
                                            </li>
                                        )
                                    })}
                                </ul>
                            )}
                        </>
                    ) : (
                        <p role="status" className="px-3 pt-2 text-caption text-text-hint">
                            불러오는 중
                        </p>
                    )}
                </div>
            )}
        </div>
    )
}
