// 필터 줄 검색칸 — Figma 00 SearchInput(306:1776). 돋보기 18(color/border-input) + 자리표시 글자(color/text-hint), 높이 40 · 모서리 6
// 입력을 멈추고 300ms 뒤 자동 검색(글자마다 요청하지 않음), Enter는 기다리지 않고 바로. 비우면 검색 해제
import { useEffect, useEffectEvent, useRef, useState, type ComponentProps } from 'react'
import { IconSearch } from '@tabler/icons-react'

const DEBOUNCE_MS = 300

type SearchInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'className'> & {
    label: string // 화면에는 안 보이는 이름(자리표시 글자는 입력하면 사라져서 이름으로 못 씀)
    value: string // 지금 적용된 검색어(주소 값)
    // 앞뒤 공백을 지운 값, 비었으면 ''. replace — 같은 입력의 두 번째 적용부터 true(뒤로 가기 기록은 입력 한 번에 하나)
    onSearch: (keyword: string, options: { replace: boolean }) => void
    className?: string // 너비 — 필터 줄에서 남은 폭을 채울 때 flex-1
}

export function SearchInput({ label, value, onSearch, className = '', onFocus, ...rest }: SearchInputProps) {
    // 입력 중인 글자는 따로 두고, 적용된 값이 밖에서 바뀌면(뒤로 가기) 따라감
    // — effect 대신 렌더 중에 맞춤(React 문서 '이전 렌더 값과 비교해 상태 바꾸기')
    // 이 칸이 보낸 값이 도착한 것이면 칸은 그대로 — 주소 반영은 transition(낮은 우선순위)이라 그사이 친 글자
    // ('A'를 보낸 뒤 친 'B')가 있을 수 있고, 덮으면 'AB'가 'A'로 바뀌어 친 글자가 사라짐(끝 공백도 같은 이유로 지킴).
    // 보낸 값은 목록으로 — 'A'가 오기 전에 'AB'까지 보냈으면 먼저 온 'A'도 이 칸이 보낸 값. 도착한 값과 그 앞 값은 지움.
    // 도착한 뒤 effect가 남은 글자를 이어서 검색함. 밖에서 바뀐 값도 지금 글자(공백 지운 값)와 같으면 덮지 않음
    const [draft, setDraft] = useState(value)
    const [applied, setApplied] = useState(value)
    const [sent, setSent] = useState<string[]>([]) // 이 칸이 보냈는데 아직 주소에 오지 않은 값(보낸 순서)
    if (value !== applied) {
        setApplied(value)
        const index = sent.indexOf(value)
        if (index >= 0) setSent(sent.slice(index + 1))
        else if (value !== draft.trim()) setDraft(value)
    }

    // 이번 입력에서 이 칸이 마지막으로 적용한 값 — 칸에 들어올 때 · Enter 뒤에는 비워 새 입력으로 봄.
    // 지금 주소 값이 그 값이면 replace, 아니면 push → '부 → 부품 → 부품필터'로 쳐도 뒤로 가기 한 번이면 검색 전 목록.
    // '이미 적용했는지'만 기억하면 뒤로 가기(포커스는 칸에 그대로) 뒤에 다시 칠 때 replace가 돼 검색 전 목록 기록을 지움
    const lastApplied = useRef<string | null>(null)
    const apply = (keyword: string) => {
        onSearch(keyword, { replace: lastApplied.current === value })
        lastApplied.current = keyword
        setSent((prev) => [...prev, keyword])
    }

    // 타이머가 울릴 때의 onSearch · 기록 여부를 씀(effect 의존성에 onSearch를 넣으면 화면이 다시 그려질 때마다
    // 새 함수라 타이머가 처음부터 다시 걸림 — 조회 응답이 올 때마다 검색이 늦어짐)
    const applyLater = useEffectEvent(apply)

    // 글자가 바뀌면 300ms 타이머를 새로 걺. 공백을 지운 값이 적용된 값과 같으면 보내지 않음(끝에 공백만 쳤을 때 · 방금 적용함).
    // 한글 조합 중에도 셈 — 마지막 글자는 다음 키를 누를 때까지 조합 중이라, 빼면 '부품'을 치고 멈춰도 검색이 안 나감.
    // 화면을 떠나거나 초기화로 칸이 새로 그려지면 정리 함수가 타이머를 지움.
    // 마지막으로 보낸 값이 아직 오는 중이면 같은 값을 다시 보내지 않음(먼저 보낸 값이 도착했을 때 겹쳐 보내지 않게)
    const lastSent = sent.at(-1)
    useEffect(() => {
        const keyword = draft.trim()
        if (keyword === value || keyword === lastSent) return
        const timer = window.setTimeout(() => applyLater(keyword), DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [draft, value, lastSent])

    return (
        <form
            role="search"
            onSubmit={(e) => {
                e.preventDefault()
                // 걸려 있던 타이머는 적용된 값이 바뀌어 effect 정리 때 지워짐. 같은 값이면 보내지 않음
                const keyword = draft.trim()
                if (keyword !== value) apply(keyword)
                lastApplied.current = null // Enter 뒤에 다시 치면 새 입력 — 방금 검색한 목록이 기록에 남게
            }}
            className={`flex h-10 items-center gap-2 rounded-md border border-border-input bg-white pr-3.5 pl-3 focus-within:border-primary ${className}`}
        >
            <IconSearch size={18} aria-hidden className="shrink-0 text-border-input" />
            <input
                {...rest}
                type="search"
                aria-label={label}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onFocus={(e) => {
                    lastApplied.current = null
                    onFocus?.(e)
                }}
                className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint [&::-webkit-search-cancel-button]:hidden"
            />
        </form>
    )
}
