// 부품 검색 상자 — 등록 양식의 품목 줄에서 부품 하나를 고름(SO-05 · PO-02 · IV-02, FR-IT-10: 활성 부품만).
// Figma SO-05(18:699) 품목 줄 검색칸(돋보기 18 · 부품명 + SKU · ▾, 높이 40 · 모서리 6) · 펼친 상자(448:2990 — 맨 위
// '검색 결과 N건', 줄마다 부품명 + SKU 두 줄 · 오른쪽 단위, 높이 44).
// WAI-ARIA combobox(목록 자동완성): 입력칸에 커서를 둔 채 ↑↓로 가리키고 Enter로 고름, Esc는 닫고 원래 값으로.
// 입력을 멈추고 300ms 뒤 검색(검색칸과 같은 간격 — 글자마다 요청하지 않음, handoff SO-05 ⑨)
import { useEffect, useId, useImperativeHandle, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { IconCheck, IconChevronDown, IconSearch } from '@tabler/icons-react'
import { useItemSearch, type ItemRow } from '@/shared/api'
import { DROPDOWN_ROW_ACTIVE, DROPDOWN_SURFACE } from '@/shared/ui'

const DEBOUNCE_MS = 300

// 고른 부품 — 품목 줄이 쓰는 값만(SKU는 요청에, 부품명과 단위는 화면 표시에, 단가는 SO-05 예상 금액에 #64).
// 단가는 고른 순간의 값이라 '예상'으로만 씀 — 확정은 제출할 때 서버가 함(FR-SO-02)
export type PickedItem = Pick<ItemRow, 'sku' | 'name' | 'unit' | 'unitPrice'>
// 칸에 보여 줄 고른 부품 — 상자가 그리는 것(부품명, SKU)만. IV-02는 IV-01 패널의 부품을 미리 채우는데 패널 상세에는 단가가
// 없어서 고른 결과(PickedItem)보다 좁힘(SO-05, PO-02는 PickedItem을 그대로 넘김)
export type ItemPickerValue = Pick<ItemRow, 'sku' | 'name'>

type ItemPickerProps = {
    value: ItemPickerValue | null // 이 줄에서 고른 부품, 없으면 null
    onChange: (item: PickedItem) => void
    // 다른 줄에 이미 담은 SKU — 목록에 남기되 회색 · '담김' · 고를 수 없음(같은 SKU 두 줄 금지 FR-SO-02 · FR-PO-03).
    // 빼지 않는 이유: '검색 결과 N건'(서버 건수)과 보이는 줄 수가 어긋나서(12/9 박성현 결정 — handoff 12/8 ④를 바꿈).
    // 이 줄의 값(value)이 들어 있어도 됨 — 그 줄은 고른 줄(체크)로 보임
    pickedSkus?: readonly string[]
    label?: string // 화면 읽기 이름(칸에 보이는 글자가 없어서)
    className?: string // 너비 — Figma 품목 줄 440
    invalid?: boolean // 빨간 테두리 — 서버가 이 줄 부품을 거절했을 때(SO-05 400). 이유 문구는 쓰는 화면이 알려 줌
    ref?: Ref<HTMLInputElement> // 입력칸 — 양식이 오류 칸으로 커서를 옮길 때(RHF setFocus)
}

export function ItemPicker({ value, onChange, pickedSkus = [], label = '부품 검색', className = '', invalid = false, ref }: ItemPickerProps) {
    const [open, setOpen] = useState(false)
    const [query, setQuery] = useState('') // 입력칸 글자 — 비어 있고 닫혀 있으면 고른 부품을 보여 줌
    const [keyword, setKeyword] = useState('') // 300ms 멈춘 뒤의 검색어(요청에 씀)
    const [active, setActive] = useState(0) // 키보드 · 마우스로 가리키는 줄
    const listId = useId()
    const chosenId = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    // 바깥 ref에도 같은 입력칸을 줌 — 안쪽은 자기 ref(닫은 뒤 커서 되돌리기 등)를 그대로 씀
    useImperativeHandle(ref, () => inputRef.current as HTMLInputElement, [])

    // 펼친 동안만 조회 — 줄마다 상자가 있어 닫힌 칸까지 부르면 품목 수만큼 요청이 나감
    const search = useItemSearch(keyword, open)
    // 실패한 뒤 성공할 때까지는 임시 목록(이전 검색어의 결과)을 보이지 않음 — 실패(일반 403 등)로 숨긴 목록이 다른 검색어 ·
    // 다시 시도의 임시 목록으로 되살아나 마우스로 골라졌음(PR #42 리뷰 3 · 4차). 조회 훅의 임시 목록 함수는 '데이터가 있던 마지막
    // 조회'만 받아 데이터 없이 실패한 직전 검색을 모르므로 여기서 기억함. 렌더 중에 맞추는 상태(effect를 거치지 않아 한 번도 보이지 않음)
    const [recovering, setRecovering] = useState(false)
    if (search.isError && !recovering) setRecovering(true)
    else if (recovering && search.isSuccess && !search.isPlaceholderData) setRecovering(false)
    const hideStale = recovering && search.isPlaceholderData
    const rows = hideStale ? [] : (search.data?.items ?? [])
    // 가리키는 줄 — 결과가 줄어 없어지면 마지막 줄. 0 아래로는 내려가지 않음: 결과가 오기 전(줄 0개)에 ↓를 누르면
    // 저장된 값이 -1이 되는데, 그대로 쓰면 결과가 와도 아무 줄도 안 가리켜 Enter가 고르지 못함(PR #42 리뷰)
    const activeIndex = Math.max(0, Math.min(active, rows.length - 1))
    const rowId = (index: number) => `${listId}-${index}`
    // 목록(listbox)이 그려져 있을 때. 실패한 뒤 다시 불러오는 동안은 목록 대신 '불러오는 중' — 이전 성공 결과를
    // 다시 고를 수 있게 되면, 일반 403(권한 없음)으로 거부된 결과를 서버가 다시 허락하기 전에 양식에 넘김(PR #42 리뷰)
    const hasList = open && rows.length > 0 && !search.isError
    // 보이는 목록이 지금 친 글자의 결과인지 — 입력 뒤 300ms(디바운스) · 새 결과를 기다리는 동안은 이전 검색어의 목록(placeholder)
    const fresh = query.trim() === keyword && !search.isPlaceholderData
    const isPickedElsewhere = (sku: string) => sku !== value?.sku && pickedSkus.includes(sku)

    // 글자가 바뀌면 300ms 타이머를 새로 걺 — 정리 함수가 이전 타이머를 지움(닫거나 화면을 떠나도 늦은 검색 없음)
    useEffect(() => {
        const next = query.trim()
        if (next === keyword) return
        const timer = window.setTimeout(() => setKeyword(next), DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [query, keyword])

    // 키보드, 마우스로 가리킨 줄이 상자 밖이면 보이게 스크롤. 목록이 화면 아래로 넘쳤으면 화면도 따라감 — 키보드만 쓰는 사람이
    // ↓로 내려간 줄을 볼 수 있게(창 높이 500에서 10번째 줄은 화면이 따라가야 보임)
    useEffect(() => {
        if (open && activeIndex >= 0) document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' })
    }, [open, activeIndex, listId])

    // 새 결과가 오면 목록 안에서만 다시 맞춤. 결과를 기다리는 동안 ↓로 내려간 뒤 새 결과가 오면 번호는 같아도 줄 위치가 바뀜
    // (긴 이름 줄은 줄바꿈으로 더 높음, PR #109 리뷰 4차). scrollIntoView는 화면과 모달 본문까지 움직여, 결과를 기다리며 화면을
    // 올린 사람을 되돌렸음(리뷰 5차) — 결과 도착은 사용자가 한 동작이 아니라 목록의 scrollTop만 바꿈. search.data는 effect 안에서
    // 쓰지 않는 신호용 값(rows는 데이터가 없으면 렌더마다 새 배열이라 안 씀). 키로 옮길 때도 돌지만 위 effect가 이미 맞춰 할 일이 없음
    useEffect(() => {
        const list = document.getElementById(listId)
        const row = document.getElementById(`${listId}-${activeIndex}`)
        if (!open || !list || !row) return
        // 화면 좌표끼리 비교 — 목록 위에 '검색 결과 N건' 줄이 있어 offsetTop은 기준 요소에 따라 달라짐
        const box = list.getBoundingClientRect()
        const line = row.getBoundingClientRect()
        if (line.top < box.top) list.scrollTop -= box.top - line.top
        else if (line.bottom > box.bottom) list.scrollTop += line.bottom - box.bottom
    }, [open, activeIndex, listId, search.data])

    // 닫기 — 고르지 않고 닫으면 친 글자를 버려 원래 고른 부품이 다시 보임. 다음에 열 때 빈 검색어(앞 10건)부터
    const close = () => {
        setOpen(false)
        setQuery('')
        setKeyword('')
    }
    const openList = () => {
        if (open) return
        setActive(0)
        setOpen(true)
    }
    const choose = (index: number) => {
        const row = rows[index]
        if (!hasList || !row || isPickedElsewhere(row.sku)) return // 다른 줄에 담은 부품은 고를 수 없음
        close()
        if (row.sku !== value?.sku) onChange({ sku: row.sku, name: row.name, unit: row.unit, unitPrice: row.unitPrice })
    }

    const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
        // 한글 조합 중의 Enter · 화살표는 조합을 끝내는 키 — 그 키로 고르거나 옮기지 않음
        if (e.nativeEvent.isComposing) return
        const last = rows.length - 1
        if (e.key === 'ArrowDown') {
            if (open) setActive(Math.min(activeIndex + 1, last))
            else openList()
        } else if (e.key === 'ArrowUp') {
            if (open) setActive(Math.max(activeIndex - 1, 0))
            else openList()
        } else if (e.key === 'Enter') {
            // 양식 안이라 Enter가 제출로 이어지지 않게 늘 막음. 실패 상태면 다시 시도.
            // 보이는 목록이 이전 검색어의 결과면 고르지 않고 지금 글자로 바로 검색 — 빨리 치고 Enter를 누르면 친 글자와 다른
            // 부품(이전 목록의 첫 줄)이 골라졌음(PR #42 리뷰 2차). 결과가 오면 Enter로 고름. 마우스는 보이는 줄을 직접 누른 것이라 그대로
            if (open && search.isError && !search.isFetching) void search.refetch()
            else if (open && fresh) choose(activeIndex)
            else if (open) setKeyword(query.trim())
        } else if (e.key === 'Escape') {
            if (!open) return // 닫혀 있으면 바깥(모달 등)이 Esc를 받게 둠
            close()
        } else if (e.key === 'Tab') {
            // 다음 칸으로 가며 닫음(커서 이동은 브라우저 기본 그대로). 조회 실패 때는 상자 안 [다시 시도]가 다음 커서 자리라
            // 바깥 onBlur만으로는 안 닫힘(PR #42 리뷰) — 다시 시도는 Enter로
            if (open) close()
            return
        } else return // 그 밖의 키는 입력칸 기본(글자 · Home · End 커서 이동)
        e.preventDefault()
    }

    // 고른 부품을 칸에 보일 때 — 닫혀 있고 친 글자가 없을 때만. 입력칸은 비어 있고 그 위에 부품명(굵게) + SKU를 겹쳐 그림
    // (입력칸 글자 한 줄로는 굵기 · 크기를 나눌 수 없음). 화면 읽기 프로그램에는 aria-describedby로 읽힘
    const showChosen = value !== null && !open && query === ''
    const count = search.data?.totalCount

    return (
        <div
            className={`relative ${className}`}
            onBlur={(e) => {
                // 커서가 상자 밖으로 나가면 닫음(목록 줄 · 다시 시도는 누를 때 커서를 가져가지 않아 안에 남음)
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
                        // 좁은 칸에서 말줄임된 부품명과 SKU 전체를 마우스로 확인(PR #109 리뷰 2차). 고른 표시는 마우스를 받지 않아
                        // (pointer-events-none) 그 위에 올려도 이 입력칸의 툴팁이 뜸. 화면 읽기 프로그램은 aria-describedby를 읽고
                        // title은 설명으로 한 번 더 읽지 않음(이름은 aria-label, 설명은 aria-describedby가 먼저)
                        title={value ? `${value.name} ${value.sku}` : undefined}
                        autoComplete="off"
                        value={query}
                        placeholder={showChosen ? '' : value ? `${value.name} ${value.sku}` : '부품명 또는 SKU 검색'}
                        onChange={(e) => {
                            setQuery(e.target.value)
                            setActive(0)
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
                            {/* 부품명이 먼저 줄고(말줄임), 그래도 모자라면 SKU도 말줄임. SKU 최대 폭은 글자 영역 - 간격(gap-2, 8px)이라
                                부품명이 0이 돼도 칸 밖으로 넘지 않음. 줄이지 않던 때는 좁은 검색칸(SO-05 창 1280)에서 SKU가 ▾와 옆 칸 위로
                                넘침(PR #109 리뷰). 화면 읽기 프로그램은 전체 이름과 SKU를 읽음(aria-describedby) */}
                            <span className="truncate text-body-strong text-text">{value.name}</span>
                            <span className="max-w-[calc(100%-0.5rem)] shrink-0 truncate text-caption text-text-secondary">{value.sku}</span>
                        </span>
                    )}
                </div>
                <IconChevronDown size={14} aria-hidden className="shrink-0 text-text-secondary" />
            </div>

            {open && (
                // 누를 때 커서를 가져가지 않음 — 입력칸에 커서가 남아 계속 칠 수 있고, 위의 onBlur가 닫지 않음.
                // 창 640 이상에서 최소 폭 320(이 PR 전 검색칸 폭): 좁은 검색칸(SO-05 창 1280에서 162)에서도 결과 줄이 덜 접힘
                // (PR #109 리뷰 2차). 검색칸보다 넓으면 오른쪽 칸 위로 겹쳐 펼쳐짐(z-10). 640 미만은 검색칸 폭 그대로 — 창 400 아래에서
                // 재고 조정 모달 본문(337)보다 넓어져 본문에 가로 스크롤이 생겼음(리뷰 3차). 창 640이면 모달 본문 520이라 320이 들어감
                <div
                    onMouseDown={(e) => e.preventDefault()}
                    className={`absolute top-full left-0 z-10 mt-1 w-full pb-2 sm:min-w-80 ${DROPDOWN_SURFACE}`}
                >
                    {search.isError && !search.isFetching ? (
                        // 조회 실패 — Figma에 없어 최소 문구(CM-10 모양을 줄인 것). Enter로도 다시 시도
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
                                // tabIndex -1: 스크롤되는 상자는 크롬에서 Tab으로 커서를 받아, 입력칸에서 Tab을 누르면 상자 안에 머물러 안 닫힘
                                <ul id={listId} role="listbox" aria-label="부품" tabIndex={-1} className="max-h-80 overflow-y-auto">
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
                                                {/* 부품명과 SKU는 말줄임 대신 줄바꿈: 앞부분이 같은 긴 이름도 고르기 전에 끝까지 보임(마우스, 키보드, 터치 모두,
                                                    PR #109 리뷰 3차). 띄어쓰기와 하이픈에서 먼저 끊고, 끊을 곳 없는 긴 SKU만 칸 끝에서 끊음(wrap-anywhere).
                                                    한 줄 이름은 지금처럼 44(min-h-11, Figma 448:2990) */}
                                                <span className="flex min-w-0 flex-1 flex-col">
                                                    <span className={`wrap-anywhere text-body ${disabled ? 'text-text-hint' : 'text-text'}`}>
                                                        {row.name}
                                                    </span>
                                                    <span className={`wrap-anywhere text-caption ${disabled ? 'text-text-hint' : 'text-text-secondary'}`}>
                                                        {row.sku}
                                                    </span>
                                                </span>
                                                {/* 다른 줄에 담은 부품 — 회색 + '담김'(12/9 박성현 결정, Figma에 없음) */}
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
