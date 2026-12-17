// 탭 — 설계 8장 Tabs(Figma TabItem). DA-01 할 일(승인 대기, 출고 대기)이 씀.
// WAI-ARIA 탭 패턴: 탭 목록(tablist) 안의 탭(tab)과 그 내용(tabpanel)을 id로 잇고, 고른 탭만 Tab 키로 들어감(나머지 tabIndex -1).
// 탭에서 왼쪽, 오른쪽 화살표로 옆 탭, Home, End로 처음과 끝 탭을 바로 고름. 커서를 옮기면 바로 그 탭을 고름(자동 선택):
// 내용이 이미 받은 데이터라 바꾸는 데 요청이 없어서(APG '지연 없이 보이면 자동 선택')
// 모양은 Figma TabItem을 보기 전 가정(12/17 커넥터가 파일을 못 엶, 설계 da-01 8장): 고른 탭은 사이드바 선택처럼 primary 글자와
// body-strong + 아래 2px primary 선, 아닌 탭은 보조 글자. 목록 좌우 여백 24는 Card 제목 줄(px-6)과 글자 시작을 맞춘 것
import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'

export type TabOption<T extends string> = { value: T; label: string }

type TabsProps<T extends string> = {
    label: string // 탭 목록 이름(화면 읽기 프로그램) — 예: '할 일'
    tabs: readonly TabOption<T>[]
    value: T
    onChange: (value: T) => void
    children: ReactNode // 고른 탭의 내용. tabpanel로 감싸 고른 탭과 이음
}

export function Tabs<T extends string>({ label, tabs, value, onChange, children }: TabsProps<T>) {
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
        // 탭 버튼은 value를 key로 그대로 남아 있어(다시 만들지 않음) 지금 바로 옮겨도 됨
        listRef.current?.querySelectorAll<HTMLButtonElement>('[role=tab]')[next]?.focus()
    }

    return (
        <>
            <div ref={listRef} role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-6 border-b border-divider px-6">
                {tabs.map((tab) => {
                    const selected = tab.value === value
                    return (
                        <button
                            key={tab.value}
                            type="button"
                            role="tab"
                            id={tabId(tab.value)}
                            aria-selected={selected}
                            // 내용은 고른 탭 것 하나만 그려서, 그 내용을 가리키는 것도 고른 탭만
                            aria-controls={selected ? panelId : undefined}
                            tabIndex={selected ? 0 : -1}
                            onClick={() => onChange(tab.value)}
                            className={`-mb-px h-11 cursor-pointer border-b-2 ${
                                selected ? 'border-primary text-body-strong text-primary' : 'border-transparent text-body text-text-secondary'
                            }`}
                        >
                            {tab.label}
                        </button>
                    )
                })}
            </div>
            {/* 내용 앞에 커서가 갈 곳이 없을 수 있어(빈 안내, 조회 실패) 내용 자체가 Tab 키로 한 번 서게 함(APG tabpanel tabindex 0) */}
            <div role="tabpanel" id={panelId} aria-labelledby={tabId(value)} tabIndex={0}>
                {children}
            </div>
        </>
    )
}
