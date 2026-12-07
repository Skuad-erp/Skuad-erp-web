// 표 상자 — 위 줄(건수 · 새로고침) + 머리줄(정렬) + 본문(표 안 스크롤) + 아래 줄(페이지 넘김)
// Figma IV-01 표 상자 353:3293 · 00 TableHeaderCell · TableCell · CM-03 · 09 · 10.
// 화면 상태(로딩 · 내용 · 빈 상태 · 오류)를 여기서 나눔 — 목록 화면마다 같은 분기를 다시 쓰지 않게
import type { ReactNode } from 'react'
import { IconRefresh } from '@tabler/icons-react'
import { formatNumber, type ListControls } from '@/shared/lib'
import { Button } from './Button'
import { Pagination } from './Pagination'

export type Column<T, S extends string = string> = {
    key: string
    header: string
    render: (row: T) => ReactNode
    sortField?: S // 있으면 머리줄을 눌러 정렬 — API 정렬 필드 이름
    align?: 'left' | 'right' // 숫자는 오른쪽(Figma TableCell '숫자')
    tone?: 'strong' | 'muted' // 강조(부품명 등) · 보조(SKU 등) — Figma TableCell
    // 열 너비 등 — 머리칸 · 칸에 함께. 표가 고정 배치(table-fixed)라 너비(w-*)를 준 열은 그 너비 그대로,
    // 안 준 열들이 남은 폭을 나눠 가짐 — 보통 가장 긴 글자 열(부품명 등) 하나만 비워 둠
    className?: string
}

type DataTableProps<T, S extends string> = {
    label: string // 표 이름(화면 읽기 프로그램) — 예: '재고 목록'
    columns: readonly Column<T, S>[]
    rowKey: (row: T) => string
    data: { items: T[]; totalCount: number; totalPages: number } | undefined
    isError: boolean
    // 다시 부르는 중 표시(isFetching)는 받지 않음 — 데이터 없이 실패한 조회를 다시 부르면 TanStack Query가
    // 상태를 pending으로 바꿔 로딩(회색 줄)으로 넘어가서, [다시 시도]의 '처리 중'은 보일 때가 없음(12/7 브라우저 확인)
    onRefresh: () => void // [새로고침] · [다시 시도] — 목록과 숫자 상자를 함께 다시 부르도록 화면이 정함(AC-13)
    list: ListControls<S>
    emptyAction?: ReactNode // 정상 0건 — 권한 있으면 등록 버튼
    noResultHint?: string // 검색 결과 없음(CM-03) 아래 줄 — 필터가 화면마다 달라 화면이 Figma 문구를 줌
}

type View = 'loading' | 'rows' | 'empty' | 'no-result' | 'error'

const SKELETON_ROWS = 10 // Figma CM-09
const TONE = { strong: 'text-body-strong text-text', muted: 'text-body text-text-secondary' } as const

export function DataTable<T, S extends string>({
    label,
    columns,
    rowKey,
    data,
    isError,
    onRefresh,
    list,
    emptyAction,
    noResultHint,
}: DataTableProps<T, S>) {
    const { page, size, sortBy, direction } = list.params
    const view = viewOf(data, isError, list.hasFilters)

    return (
        // 높이: 행만큼(flex-initial — 행이 적으면 상자가 줄고 아래 줄이 마지막 행 바로 아래), 화면을 넘으면
        // 남은 높이까지만 줄고(min-h-0) 본문만 스크롤(목록 표 공통 3). 쓰는 화면은 바깥을 flex h-screen flex-col로
        <section aria-label={label} className="flex min-h-0 flex-initial flex-col overflow-hidden rounded-lg border border-divider bg-white">
            <div className="flex h-11 shrink-0 items-center justify-between pr-2.5 pl-4">
                <p className="text-caption text-text-secondary">{countText(view, data, page, size)}</p>
                {view === 'loading' ? (
                    <p role="status" className="sr-only">
                        불러오는 중
                    </p>
                ) : (
                    <button
                        type="button"
                        onClick={onRefresh}
                        className="flex h-10 cursor-pointer items-center gap-1.5 rounded-md pr-3.5 pl-3 text-body text-text"
                    >
                        <IconRefresh size={16} aria-hidden />
                        새로고침
                    </button>
                )}
            </div>

            {/* 이 안만 스크롤 — 머리줄은 위에 붙고, 위 줄 · 아래 줄은 고정(목록 표 공통) */}
            <div className="flex min-h-0 flex-1 flex-col overflow-auto">
                {/* table-fixed: 열 너비를 머리칸 너비로만 정함 — 자동 배치면 검색 · 필터 · 페이지마다 칸 글자 길이에 따라
                    열 너비가 바뀌어 표가 흔들림. 넘치는 글자는 칸 안에서 말줄임 */}
                <table className="w-full table-fixed border-collapse">
                    <thead className="sticky top-0 bg-divider">
                        <tr>
                            {columns.map((col) => {
                                const field = col.sortField
                                const sorted = field !== undefined && field === sortBy
                                return (
                                    <th
                                        key={col.key}
                                        scope="col"
                                        aria-sort={sorted ? (direction === 'ASC' ? 'ascending' : 'descending') : undefined}
                                        className={`h-10 px-4 text-caption-strong whitespace-nowrap text-text-secondary ${
                                            col.align === 'right' ? 'text-right' : 'text-left'
                                        } ${col.className ?? ''}`}
                                    >
                                        {field === undefined ? (
                                            col.header
                                        ) : (
                                            <button type="button" onClick={() => list.toggleSort(field)} className="cursor-pointer">
                                                {col.header}
                                                {sorted && <span aria-hidden>{direction === 'ASC' ? ' ↑' : ' ↓'}</span>}
                                            </button>
                                        )}
                                    </th>
                                )
                            })}
                        </tr>
                    </thead>
                    <tbody>
                        {view === 'rows' &&
                            data?.items.map((row) => (
                                <tr key={rowKey(row)}>
                                    {columns.map((col) => (
                                        <td
                                            key={col.key}
                                            className={`h-11 truncate border-b border-divider px-4 ${
                                                col.tone ? TONE[col.tone] : 'text-body text-text'
                                            } ${col.align === 'right' ? 'text-right' : 'text-left'} ${col.className ?? ''}`}
                                        >
                                            {col.render(row)}
                                        </td>
                                    ))}
                                </tr>
                            ))}
                        {view === 'loading' &&
                            Array.from({ length: SKELETON_ROWS }, (_, i) => (
                                <tr key={i} aria-hidden>
                                    <td colSpan={columns.length} className="h-11 border-b border-divider px-4">
                                        <div className={`h-3 rounded-xs bg-divider ${i % 2 === 0 ? 'w-full' : 'w-7/8'}`} />
                                    </td>
                                </tr>
                            ))}
                    </tbody>
                </table>

                {view === 'empty' && <StateMessage title="아직 등록된 항목이 없습니다" action={emptyAction} />}
                {view === 'no-result' && (
                    <StateMessage
                        title="조회 결과가 없습니다"
                        description={noResultHint}
                        action={
                            <Button variant="secondary" onClick={list.resetFilters} className="w-30">
                                필터 초기화
                            </Button>
                        }
                    />
                )}
                {view === 'error' && (
                    <StateMessage
                        tone="danger"
                        title="목록을 불러오지 못했습니다"
                        description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
                        action={
                            <Button variant="secondary" onClick={onRefresh} className="w-30">
                                다시 시도
                            </Button>
                        }
                    />
                )}
            </div>

            {view !== 'loading' && (
                <Pagination
                    page={page}
                    totalPages={view === 'rows' ? data?.totalPages : undefined}
                    size={size}
                    sizes={list.sizes}
                    onPageChange={list.setPage}
                    onSizeChange={list.setSize}
                />
            )}
        </section>
    )
}

// 데이터 → 오류 → 로딩 순 — 다시 불러오기가 실패해도 보던 목록을 지우지 않음(MY-01과 같은 기준)
function viewOf(data: { items: unknown[]; totalCount: number } | undefined, isError: boolean, hasFilters: boolean): View {
    if (data) {
        if (data.items.length > 0) return 'rows'
        if (data.totalCount > 0) return 'loading' // 범위 밖 페이지 — useLastPageFallback이 마지막 페이지로 다시 부르는 중
        return hasFilters ? 'no-result' : 'empty'
    }
    return isError ? 'error' : 'loading'
}

// Figma: "전체 801건 중 1–20" · 0건 "전체 0건" · 실패 "전체 —건"(0으로 보이지 않게) · 불러오는 중은 비움(CM-09)
function countText(view: View, data: { items: unknown[]; totalCount: number } | undefined, page: number, size: number) {
    if (view === 'error') return '전체 —건'
    if (view === 'loading' || !data) return ''
    if (data.totalCount === 0) return '전체 0건'
    const from = (page - 1) * size + 1
    return `전체 ${formatNumber(data.totalCount)}건 중 ${formatNumber(from)}–${formatNumber(from + data.items.length - 1)}`
}

// 빈 상태 · 검색 결과 없음 · 조회 실패 — 표 본문 가운데(Figma CM-03 · CM-10)
function StateMessage({
    title,
    description,
    action,
    tone = 'default',
}: {
    title: string
    description?: string
    action?: ReactNode
    tone?: 'default' | 'danger'
}) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center px-4 py-16 text-center">
            <p className={`text-heading ${tone === 'danger' ? 'text-danger' : 'text-text'}`}>{title}</p>
            {description && <p className="mt-2 text-body text-text-secondary">{description}</p>}
            {action && <div className="mt-6">{action}</div>}
        </div>
    )
}
