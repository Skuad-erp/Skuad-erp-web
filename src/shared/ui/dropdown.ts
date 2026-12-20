// 펼침 상자 모양과 바깥 클릭 닫기. 선택칸과 부품 검색 상자가 같이 씀
import { useEffect, type RefObject } from 'react'

// 펼침 상자 겉모양. 자리와 너비는 쓰는 곳마다 달라 따로 둠
export const DROPDOWN_SURFACE = 'rounded-lg border border-divider bg-white shadow-dropdown'

// 선택칸 펼침 상자. 칸 바로 아래, 글자 폭(칸보다 좁지 않게)
export const DROPDOWN_PANEL = `absolute top-full left-0 z-10 mt-1 max-h-72 w-max max-w-80 min-w-full overflow-y-auto py-1 ${DROPDOWN_SURFACE}`

export const DROPDOWN_ROW = 'flex h-9 cursor-pointer items-center gap-2 px-3 text-body whitespace-nowrap text-text'

// 펼침 상자 맨 위 검색칸 자리. 스크롤해도 위에 남게 고정(-top-1은 상자 위 여백만큼)
export const DROPDOWN_SEARCH_BAR = 'sticky -top-1 z-1 border-b border-divider bg-white'

// 검색어(다듬고 소문자로 바꾼 값)가 후보 이름이나 코드에 들었는지
export const matchesQuery = (option: { value: string; label: string }, q: string) =>
    option.label.toLowerCase().includes(q) || option.value.toLowerCase().includes(q)

// 검색 결과가 없을 때 글. 받침에 따라 '지점이', '창고가'
export function noMatchText(label: string) {
    const code = label.charCodeAt(label.length - 1) - 0xac00
    const batchim = code >= 0 && code < 11172 && code % 28 !== 0
    return `일치하는 ${label}${batchim ? '이' : '가'} 없습니다`
}

// 가리킨 줄. 연회색 바탕만으로는 흰 바탕과 대비가 약해 왼쪽 막대를 더함
export const DROPDOWN_ROW_ACTIVE =
    'relative bg-surface-subtle before:absolute before:inset-y-0 before:left-0 before:w-0.75 before:bg-primary'

// 펼친 동안만 바깥 누름을 듣고 닫음(Tab으로 나가는 건 각 부품의 onBlur)
export function useCloseOnOutsidePointer(rootRef: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
    useEffect(() => {
        if (!open) return
        const onPointerDown = (e: PointerEvent) => {
            if (!rootRef.current?.contains(e.target as Node)) close()
        }
        document.addEventListener('pointerdown', onPointerDown)
        return () => document.removeEventListener('pointerdown', onPointerDown)
    }, [rootRef, open, close])
}
