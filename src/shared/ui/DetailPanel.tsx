// 목록 오른쪽 상세 패널 틀. 본문만 스크롤되고 머리와 아래 버튼 줄은 고정
// 닫기(X)는 늘 있음(고른 줄을 다시 눌러도 닫힘). 고른 줄이 표에서 빠졌거나 불러오기가 실패해도 닫을 수 있게
// 내용과 상태(로딩, 오류, 찾을 수 없음)는 쓰는 화면이 채움
import type { ReactNode } from 'react'
import { IconX } from '@tabler/icons-react'

type DetailPanelProps = {
    label: string // 패널 이름(화면 읽기 프로그램용)
    onClose: () => void
    header?: ReactNode // 데이터가 없으면(로딩, 오류) 비움. 그때도 닫기는 보임
    footer?: ReactNode
    children: ReactNode
}

export function DetailPanel({ label, onClose, header, footer, children }: DetailPanelProps) {
    return (
        <section aria-label={label} className="flex w-100 shrink-0 flex-col overflow-hidden rounded-lg border border-divider bg-white">
            <div className="flex shrink-0 items-start gap-2 px-4 pt-4">
                <div className="min-w-0 flex-1">{header}</div>
                <button
                    type="button"
                    aria-label="상세 닫기"
                    onClick={onClose}
                    className="-m-1 shrink-0 cursor-pointer rounded p-1 text-text-secondary"
                >
                    <IconX size={20} stroke={1.6} aria-hidden />
                </button>
            </div>
            {/* relative: 안의 sr-only(absolute)가 이 영역을 기준으로 놓이게. 없으면 문서 높이가 늘어 화면 전체가 스크롤됨 */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto">{children}</div>
            {footer && <div className="flex shrink-0 justify-end gap-2 border-t border-divider px-4 py-2">{footer}</div>}
        </section>
    )
}
