// 펼침 상자 모양 · 바깥 클릭 닫기 — 필터 줄 선택칸(Select · MultiSelect)과 부품 검색 상자(features/item-picker)가 같이 씀
import { useEffect, type RefObject } from 'react'

// 펼침 상자의 겉모양 — Figma 부품 검색 펼침(448:2990)의 상자(흰 바탕 · color/divider · 모서리 8 · 그림자).
// 자리 · 너비는 쓰는 곳마다 달라(선택칸은 글자 폭, 부품 검색은 칸 폭) 겉모양만 따로 둠
export const DROPDOWN_SURFACE = 'rounded-lg border border-divider bg-white shadow-dropdown'

// 선택칸 펼침 상자 — Figma에 선택칸 펼친 모양이 없어 위 겉모양을 씀. 칸 바로 아래, 글자 폭(칸보다 좁지 않게)
export const DROPDOWN_PANEL = `absolute top-full left-0 z-10 mt-1 max-h-72 w-max max-w-80 min-w-full overflow-y-auto py-1 ${DROPDOWN_SURFACE}`

// 펼침 상자 한 줄 — 높이 36(가리킨 줄 표시는 아래 DROPDOWN_ROW_ACTIVE, MultiSelect는 마우스 올림만 연회색)
export const DROPDOWN_ROW = 'flex h-9 cursor-pointer items-center gap-2 px-3 text-body whitespace-nowrap text-text'

// 키보드(↑↓) · 마우스로 가리킨 줄 — 연회색 바탕만으로는 흰 바탕과 대비가 약 1.07:1이라 안 보임(PR #19 리뷰).
// 표의 고른 줄(Figma IV-01: color/surface-subtle + 왼쪽 3px color/primary 막대)과 같은 표시를 씀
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
