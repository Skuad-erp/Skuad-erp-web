// 필터 줄 검색칸 — Figma 00 SearchInput(306:1776). 돋보기 18(color/border-input) + 자리표시 글자(color/text-hint), 높이 40 · 모서리 6
// Enter를 눌러야 검색(글자마다 요청하지 않음). 비우고 Enter면 검색 해제
import { useState, type ComponentProps } from 'react'
import { IconSearch } from '@tabler/icons-react'

type SearchInputProps = Omit<ComponentProps<'input'>, 'value' | 'onChange' | 'type' | 'className'> & {
    label: string // 화면에는 안 보이는 이름(자리표시 글자는 입력하면 사라져서 이름으로 못 씀)
    value: string // 지금 적용된 검색어(주소 값)
    onSearch: (keyword: string) => void // 앞뒤 공백을 지운 값, 비었으면 ''
    className?: string // 너비 — 필터 줄에서 남은 폭을 채울 때 flex-1
}

export function SearchInput({ label, value, onSearch, className = '', ...rest }: SearchInputProps) {
    // 입력 중인 글자는 따로 두고, 적용된 값이 밖에서 바뀌면(필터 초기화 · 뒤로 가기) 따라감
    // — effect 대신 렌더 중에 맞춤(React 문서 '이전 렌더 값과 비교해 상태 바꾸기')
    const [draft, setDraft] = useState(value)
    const [applied, setApplied] = useState(value)
    if (value !== applied) {
        setApplied(value)
        setDraft(value)
    }

    return (
        <form
            role="search"
            onSubmit={(e) => {
                e.preventDefault()
                onSearch(draft.trim())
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
                className="min-w-0 flex-1 bg-transparent text-body text-text outline-none placeholder:text-text-hint [&::-webkit-search-cancel-button]:hidden"
            />
        </form>
    )
}
