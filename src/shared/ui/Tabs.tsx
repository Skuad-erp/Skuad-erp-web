// 탭(WAI-ARIA 탭 패턴). 화살표로 옮기면 바로 그 탭을 고름(내용이 이미 받은 데이터라)
// 카드 제목 줄 자리에 놓는 모양. 옆 카드 제목과 높이, 글자를 맞춤
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

export type TabOption<T extends string> = { value: T; label: string }

type TabsProps<T extends string> = {
    label: string // 탭 목록 이름(화면 읽기 프로그램용)
    tabs: readonly TabOption<T>[]
    value: T
    onChange: (value: T) => void
    aside?: ReactNode // 탭 줄 오른쪽 끝 안내(탭 목록 밖)
    children: ReactNode // 고른 탭의 내용. tabpanel로 감싸 고른 탭과 이음
}

export function Tabs<T extends string>({ label, tabs, value, onChange, aside, children }: TabsProps<T>) {
    const baseId = useId()
    const listRef = useRef<HTMLDivElement>(null)
    const tabId = (tab: T) => `${baseId}-tab-${tab}`
    const panelId = `${baseId}-panel`

    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        const index = tabs.findIndex((t) => t.value === value)
        const last = tabs.length - 1
        let next: number
        if (e.key === 'ArrowRight') next = index >= last ? 0 : index + 1 // 끝에서는 처음으로(APG)
        else if (e.key === 'ArrowLeft') next = index <= 0 ? last : index - 1
        else if (e.key === 'Home') next = 0
        else if (e.key === 'End') next = last
        else return
        e.preventDefault() // Home, End가 페이지를 끝까지 굴리지 않게
        onChange(tabs[next].value)
        // 탭 버튼은 다시 만들어지지 않아 바로 포커스를 옮겨도 됨
        listRef.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
    }

    return (
        <>
            <div className="flex items-center gap-4 border-b border-divider px-6">
                <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-6">
                    {tabs.map((tab) => {
                        const selected = tab.value === value
                        return (
                            <button
                                key={tab.value}
                                type="button"
                                role="tab"
                                id={tabId(tab.value)}
                                aria-selected={selected}
                                // 내용은 고른 탭 것만 그려서 aria-controls도 고른 탭만
                                aria-controls={selected ? panelId : undefined}
                                tabIndex={selected ? 0 : -1}
                                onClick={() => onChange(tab.value)}
                                className={`-mb-px h-13 cursor-pointer border-b-2 text-body-strong ${
                                    selected ? 'border-primary text-text' : 'border-transparent text-text-hint'
                                }`}
                            >
                                {tab.label}
                            </button>
                        )
                    })}
                </div>
                {aside && <div className="ml-auto">{aside}</div>}
            </div>
            {/* 내용에 포커스 갈 곳이 없을 수 있어 패널 자체가 Tab으로 한 번 서게 함 */}
            <div role="tabpanel" id={panelId} aria-labelledby={tabId(value)} tabIndex={0}>
                {children}
            </div>
        </>
    )
}
