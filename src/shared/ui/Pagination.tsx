// 표 상자 아래 줄(쪽 번호)과 위 줄의 페이지당 칸
import { useId, type ReactNode } from 'react'
import { IconChevronDown, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'

type PaginationProps = {
    page: number
    totalPages?: number // 없거나 0이면 줄을 그리지 않음(빈 상태, 조회 실패)
    onPageChange: (page: number) => void
}

// 번호는 5개씩 묶어 보임(1부터 5, 6부터 10)
const PAGES_PER_BLOCK = 5

export function Pagination({ page, totalPages, onPageChange }: PaginationProps) {
    if (totalPages === undefined || totalPages <= 0) return null
    // 주소의 page가 범위 밖이면 마지막 묶음을 그림(곧 useLastPageFallback이 마지막 페이지로 바꿈)
    const first = Math.floor((Math.min(page, totalPages) - 1) / PAGES_PER_BLOCK) * PAGES_PER_BLOCK + 1
    const last = Math.min(first + PAGES_PER_BLOCK - 1, totalPages)
    const pages = Array.from({ length: last - first + 1 }, (_, i) => first + i)
    // 1쪽이면 번호만. 묶음이 하나면 처음과 끝 번호가 다 보여서 맨 앞, 맨 끝을 뺌
    const hasSteps = totalPages > 1
    const hasEnds = totalPages > PAGES_PER_BLOCK
    return (
        <nav aria-label="페이지" className="flex min-h-14 shrink-0 flex-wrap items-center justify-center gap-2 px-4 py-2.5">
            {hasEnds && (
                <StepButton disabled={page <= 1} onClick={() => onPageChange(1)}>
                    맨 앞
                </StepButton>
            )}
            {hasSteps && (
                <StepButton label="이전 페이지" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>
                    <IconChevronLeft size={14} aria-hidden />
                </StepButton>
            )}
            {/* 묶음이 둘 이상이면 번호 5칸 너비를 유지. 마지막 묶음에서 번호가 줄어도 양옆 버튼이 움직이지 않게 */}
            <div className={`flex gap-2 ${hasEnds ? 'min-w-43' : ''}`}>
                {pages.map((item) => (
                    <button
                        key={item}
                        type="button"
                        aria-label={`${item}페이지`}
                        aria-current={item === page ? 'page' : undefined}
                        onClick={() => item !== page && onPageChange(item)}
                        className={`size-7 cursor-pointer ${
                            item === page ? 'rounded-md bg-primary text-body-strong text-white' : 'rounded-sm text-caption text-text'
                        }`}
                    >
                        {item}
                    </button>
                ))}
            </div>
            {hasSteps && (
                <StepButton label="다음 페이지" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)}>
                    <IconChevronRight size={14} aria-hidden />
                </StepButton>
            )}
            {hasEnds && (
                <StepButton disabled={page >= totalPages} onClick={() => onPageChange(totalPages)}>
                    맨 끝
                </StepButton>
            )}
        </nav>
    )
}

type PageSizeSelectProps = {
    size: number
    sizes: readonly number[]
    onChange: (size: number) => void
}

const SIZE_SELECT = 'h-7 cursor-pointer appearance-none rounded-md border border-border-input bg-white pr-6 pl-2 text-caption text-text'

// 페이지당 칸. 표 위 줄 새로고침 왼쪽에 둬서 목록을 보기 전에 정함
export function PageSizeSelect({ size, sizes, onChange }: PageSizeSelectProps) {
    const id = useId()
    return (
        <div className="flex items-center gap-2">
            <label htmlFor={id} className="text-caption text-text-secondary">
                페이지당
            </label>
            <div className="relative">
                <select
                    id={id}
                    value={size}
                    onChange={(e) => onChange(Number(e.target.value))}
                    className={SIZE_SELECT}
                >
                    {sizes.map((s) => (
                        <option key={s} value={s}>
                            {s}
                        </option>
                    ))}
                </select>
                <IconChevronDown
                    size={14}
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 right-1.5 -translate-y-1/2 text-text-secondary"
                />
            </div>
        </div>
    )
}

type StepButtonProps = {
    label?: string // 아이콘만 있는 버튼의 이름
    disabled: boolean
    onClick: () => void
    children: ReactNode
}

// 번호 양옆의 이동 버튼. 더 갈 곳이 없으면 흐리게
function StepButton({ label, disabled, onClick, children }: StepButtonProps) {
    return (
        <button
            type="button"
            aria-label={label}
            disabled={disabled}
            onClick={onClick}
            className={`flex h-7 cursor-pointer items-center justify-center rounded-sm border border-border-input text-caption text-text disabled:cursor-default disabled:border-divider disabled:text-text-hint ${
                label ? 'w-7' : 'px-2.5'
            }`}
        >
            {children}
        </button>
    )
}
