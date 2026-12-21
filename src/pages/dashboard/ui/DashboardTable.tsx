// 대시보드 카드 안의 작은 표. DataTable은 페이지, 정렬이 필수라 안 쓰고 모양만 맞춤
// rowTo를 주면 줄 어디를 눌러도 그 주소로 감(12/20). 키보드와 새 탭 열기는 첫 칸 링크로
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button, ColGroup, StateMessage, useColumnWidths } from '@/shared/ui'

export type DashboardColumn<T> = {
    key: string
    header: string
    render: (row: T) => ReactNode
    width: number // 1440 화면에서의 폭(px). 카드가 넓어지면 모든 열이 비율대로 늘어남(12/21)
    tone?: 'strong' | 'muted'
}

type DashboardTableProps<T> = {
    label: string // 화면 읽기 프로그램용 표 이름
    columns: readonly DashboardColumn<T>[]
    rows: readonly T[] | undefined // undefined면 처음 받는 중
    rowKey: (row: T) => string
    empty: string // 정상 0건 안내
    error?: { title: string; onRetry: () => void } // 데이터 없이 실패했을 때만
    rowTo?: (row: T) => string // 줄을 누르면 갈 주소
}

const CELL_X = 'px-1.5 first:pl-4 last:pr-4' // DataTable과 같은 칸 좌우 여백
const TONE = { strong: 'text-body-strong text-text', muted: 'text-body text-text-secondary' } as const
const SKELETON_ROWS = 3

export function DashboardTable<T>({ label, columns, rows, rowKey, empty, error, rowTo }: DashboardTableProps<T>) {
    const navigate = useNavigate()
    // 오류, 0건으로 표를 안 그려도 훅은 늘 부름(훅 순서 규칙)
    const { tableRef, minWidth, widths } = useColumnWidths(columns)
    if (error) {
        return (
            <StateMessage
                tone="danger"
                title={error.title}
                description="잠시 후 다시 시도해 주세요."
                action={
                    <Button variant="secondary" onClick={error.onRetry} className="w-30">
                        다시 시도
                    </Button>
                }
            />
        )
    }
    if (rows?.length === 0) return <StateMessage title={empty} />

    return (
        // 줄이 많으면 이 안에서만 스크롤. 최대 높이는 할 일 카드와 같게 맞춰 두 카드 아래가 맞음
        <div className="max-h-98 overflow-auto">
            <table
                ref={tableRef}
                aria-label={label}
                aria-busy={rows === undefined}
                className="w-full table-fixed border-collapse"
                style={{ minWidth }}
            >
                <ColGroup widths={widths} />
                <thead className="sticky top-0 bg-divider">
                    <tr>
                        {columns.map((col) => (
                            <th
                                key={col.key}
                                scope="col"
                                className={`h-10 ${CELL_X} truncate text-left text-caption-strong text-text-secondary`}
                            >
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows
                        ? rows.map((row) => (
                              <tr
                                  key={rowKey(row)}
                                  // 링크를 직접 누르면 링크가 옮겨 줌(두 번 이동하지 않게 여기선 건너뜀)
                                  onClick={rowTo ? (e) => !(e.target as Element).closest('a') && navigate(rowTo(row)) : undefined}
                                  className={rowTo ? 'cursor-pointer hover:bg-surface-subtle' : undefined}
                              >
                                  {columns.map((col, i) => (
                                      <td
                                          key={col.key}
                                          className={`h-11 truncate border-b border-divider ${CELL_X} ${
                                              col.tone ? TONE[col.tone] : 'text-body text-text'
                                          } text-left`}
                                      >
                                          {rowTo && i === 0 ? (
                                              <Link to={rowTo(row)} className="block truncate">
                                                  {col.render(row)}
                                              </Link>
                                          ) : (
                                              col.render(row)
                                          )}
                                      </td>
                                  ))}
                              </tr>
                          ))
                        : // 받는 중: 회색 줄
                          Array.from({ length: SKELETON_ROWS }, (_, i) => (
                              <tr key={i} aria-hidden>
                                  <td colSpan={columns.length} className="h-11 border-b border-divider px-4">
                                      <div className={`h-3 rounded-xs bg-divider ${i % 2 === 0 ? 'w-full' : 'w-7/8'}`} />
                                  </td>
                              </tr>
                          ))}
                </tbody>
            </table>
        </div>
    )
}
