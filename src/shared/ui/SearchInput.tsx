// 필터 줄 검색칸. 입력을 멈추고 300ms 뒤 자동 검색, Enter는 바로. 비우면 검색 해제
// 폭은 모든 목록에서 같게 288(남은 폭을 채우면 필터가 적은 화면에서 너무 길어짐)
// 필터 줄이 넘칠 때만 160까지 줄어듦(자리표시 글자가 들어가는 폭). 재고 이력이 1440 한 줄에 들어가게(12/21)
import { useEffect, useEffectEvent, useRef, useState, type ComponentProps } from 'react'
import { IconSearch } from '@tabler/icons-react'

const DEBOUNCE_MS = 300
const BOX =
    'flex h-10 w-72 min-w-40 items-center gap-2 rounded-md border border-border-input bg-white pr-3.5 pl-3 focus-within:border-primary'

type SearchInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'className'> & {
    label: string // 화면에 안 보이는 이름(자리표시 글자는 입력하면 사라져서)
    value: string // 지금 적용된 검색어(주소 값)
    // 공백을 지운 값. replace는 같은 입력의 두 번째 적용부터 true(기록은 입력 한 번에 하나)
    onSearch: (keyword: string, options: { replace: boolean }) => void
}

export function SearchInput({ label, value, onSearch, onFocus, ...rest }: SearchInputProps) {
    // 보낸 적 없는 값이 오면(뒤로 가기) 렌더 중에 칸을 맞추고 대기 목록을 비움
    // 이 칸이 보낸 값이 도착한 거면 칸은 그대로 둠. 주소 반영이 늦어 그사이 친 글자를 덮으면 사라짐
    const [draft, setDraft] = useState(value)
    const [applied, setApplied] = useState(value)
    const [sent, setSent] = useState<string[]>([]) // 이 칸이 보냈는데 아직 주소에 오지 않은 값(보낸 순서)
    if (value !== applied) {
        setApplied(value)
        const index = sent.indexOf(value)
        if (index >= 0) setSent(sent.slice(index + 1))
        else {
            setSent([])
            if (value !== draft.trim()) setDraft(value)
        }
    }

    // 기록 맨 위의 검색어. value는 늦게 그려져서 보냈는데 아직 안 온 값이 있으면 그 값이 맨 위
    const top = sent.at(-1) ?? value

    // 이번 입력에서 마지막으로 적용한 값. 기록 맨 위가 이 값이면 replace라 뒤로 가기 한 번에 검색 전 목록
    // 맨 위와 같은 값은 보내지 않음(대기 목록에 같은 값이 둘 남으면 자동 검색이 막힘)
    const lastApplied = useRef<string | null>(null)
    const apply = (keyword: string) => {
        if (keyword === top) return
        onSearch(keyword, { replace: lastApplied.current === top })
        lastApplied.current = keyword
        setSent((prev) => [...prev, keyword])
    }

    // onSearch를 effect 의존성에 넣으면 렌더마다 타이머가 다시 걸려 검색이 늦어짐
    const applyLater = useEffectEvent(apply)

    // 한글 조합 중에도 타이머를 걺. 빼면 마지막 글자에서 멈췄을 때 검색이 안 나감
    useEffect(() => {
        const keyword = draft.trim()
        if (keyword === top) return
        const timer = window.setTimeout(() => applyLater(keyword), DEBOUNCE_MS)
        return () => window.clearTimeout(timer)
    }, [draft, top])

    return (
        <form
            role="search"
            onSubmit={(e) => {
                e.preventDefault()
                // 걸려 있던 타이머는 effect 정리 때 지워짐
                apply(draft.trim())
                lastApplied.current = null // Enter 뒤에 치면 새 입력(방금 검색한 목록이 기록에 남게)
            }}
            className={BOX}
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
