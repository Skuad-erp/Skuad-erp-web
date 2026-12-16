// 표 상자 아래 줄 — 가운데 이전 · 쪽 번호 · 다음, 오른쪽 끝 페이지당(Figma 00 Pagination 306:1880 · 목록 표 공통 233:3)
import { useId } from 'react'
import { IconChevronDown, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'

type PaginationProps = {
    page: number
    totalPages?: number // 없거나 0이면 쪽 번호를 숨김(빈 상태 · 조회 실패 — Figma CM-03 · CM-10)
    size: number
    sizes: readonly number[]
    onPageChange: (page: number) => void
    onSizeChange: (size: number) => void
}

export function Pagination({ page, totalPages, size, sizes, onPageChange, onSizeChange }: PaginationProps) {
    const sizeId = useId()

    return (
        // 3칸 격자: 쪽 번호는 가운데 칸, 페이지당은 오른쪽 칸. 양옆 칸은 최소 '내용 폭'이라 상자가 넉넉하면 두 칸이 같아 쪽 번호가
        // 가운데, 좁으면 쪽 번호가 왼쪽으로 비켜 남. 페이지당을 absolute로 두던 때는 좁은 상자(IV-01 패널 옆)에서 '다음'과 겹침(12/16)
        // @container: 이 줄의 폭으로 배치를 고름. 576(36rem)보다 좁으면 두 줄(위 쪽 번호, 아래 페이지당)이고, 더 좁으면 쪽 번호도 줄바꿈.
        // 576 = 쪽 번호가 가장 많을 때(이전, 1, …, 다섯 쪽, …, 끝, 다음 약 404) + 페이지당 103 + 간격 24 + 좌우 여백 32 + 여유.
        // 한 줄로만 두면 그보다 좁을 때 페이지당이 표 상자(overflow hidden) 밖으로 밀려 잘림(PR #109 리뷰: IV-01 20쪽, 창 1152)
        <div className="@container shrink-0">
            <div className="grid min-h-14 grid-cols-[minmax(max-content,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 px-4 @max-[36rem]:grid-cols-1 @max-[36rem]:justify-items-center @max-[36rem]:gap-2 @max-[36rem]:py-2.5">
                {totalPages !== undefined && totalPages > 0 && (
                    <nav
                        aria-label="페이지"
                        className="col-start-2 flex items-center gap-2 @max-[36rem]:col-start-1 @max-[36rem]:flex-wrap @max-[36rem]:justify-center"
                    >
                        <StepButton direction="prev" disabled={page <= 1} onClick={() => onPageChange(page - 1)} />
                        {pageItems(page, totalPages).map((item, i) =>
                            item === 'gap' ? (
                                <span key={`gap-${i}`} aria-hidden className="text-caption text-text-secondary">
                                    …
                                </span>
                            ) : (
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
                            ),
                        )}
                        <StepButton direction="next" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} />
                    </nav>
                )}
                <div className="col-start-3 flex items-center gap-2 justify-self-end @max-[36rem]:col-start-1 @max-[36rem]:justify-self-center">
                    <label htmlFor={sizeId} className="text-caption text-text-secondary">
                        페이지당
                    </label>
                    <div className="relative">
                        <select
                            id={sizeId}
                            value={size}
                            onChange={(e) => onSizeChange(Number(e.target.value))}
                            className="h-7 cursor-pointer appearance-none rounded-md border border-border-input bg-white pr-6 pl-2 text-caption text-text"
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
            </div>
        </div>
    )
}

// 이전 · 다음 — 첫 페이지의 이전 · 마지막 페이지의 다음은 흐리게(Figma)
function StepButton({ direction, disabled, onClick }: { direction: 'prev' | 'next'; disabled: boolean; onClick: () => void }) {
    const prev = direction === 'prev'
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            className={`flex h-7 cursor-pointer items-center gap-0.5 rounded-sm border border-border-input text-caption text-text disabled:cursor-default disabled:border-divider disabled:text-text-hint ${
                prev ? 'pr-2.5 pl-1.5' : 'pr-1.5 pl-2.5'
            }`}
        >
            {prev && <IconChevronLeft size={14} aria-hidden />}
            {prev ? '이전' : '다음'}
            {!prev && <IconChevronRight size={14} aria-hidden />}
        </button>
    )
}

// 쪽 번호 — 현재 쪽 주변 5개 + 처음 · 끝, 건너뛴 곳은 …(Figma: 1쪽이면 1 2 3 4 5 … 41)
function pageItems(page: number, totalPages: number): (number | 'gap')[] {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1)
    const end = Math.min(totalPages, Math.max(page + 2, 5))
    const start = Math.max(1, end - 4)
    const items: (number | 'gap')[] = []
    if (start > 1) items.push(1)
    if (start > 2) items.push('gap')
    for (let i = start; i <= end; i++) items.push(i)
    if (end < totalPages - 1) items.push('gap')
    if (end < totalPages) items.push(totalPages)
    return items
}
