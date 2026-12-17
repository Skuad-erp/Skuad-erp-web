// 대시보드 카드 안의 작은 표: 머리줄, 줄, 받는 중, 0건, 조회 실패(설계 docs/designs/da-01-dashboard.md 7장 D1).
// 공통 DataTable은 페이지, 정렬, 건수 줄(list)이 필수라 쓰지 않고, 칸 높이와 여백과 글자만 DataTable과 같게 맞춤
import type { ReactNode } from 'react'
import { Button, StateMessage } from '@/shared/ui'

export type DashboardColumn<T> = {
    key: string
    header: string
    render: (row: T) => ReactNode
    width?: number // px. 안 준 열(품목) 하나가 남은 폭을 가짐(DataTable과 같은 고정 배치)
    align?: 'right'
    tone?: 'strong' | 'muted' // 강조(주문번호), 보조(날짜, 구분)
}

type DashboardTableProps<T> = {
    label: string // 표 이름(화면 읽기 프로그램)
    columns: readonly DashboardColumn<T>[]
    rows: readonly T[] | undefined // undefined면 처음 받는 중
    rowKey: (row: T) => string
    empty: string // 정상 0건 안내(조회 실패와 다른 글자, F-08)
    error?: { title: string; onRetry: () => void } // 데이터 없이 실패. 다시 받기가 실패해도 보던 줄이 있으면 화면이 주지 않음
}

const CELL_X = 'px-1.5 first:pl-4 last:pr-4' // DataTable과 같은 칸 좌우 여백
const TONE = { strong: 'text-body-strong text-text', muted: 'text-body text-text-secondary' } as const
const SKELETON_ROWS = 3

export function DashboardTable<T>({ label, columns, rows, rowKey, empty, error }: DashboardTableProps<T>) {
    if (error) {
        return (
            <StateMessage
                tone="danger"
                title={error.title}
                description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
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
        // 줄이 많으면(도착 지연은 개수 제한 없음) 이 안에서만 세로 스크롤, 머리줄은 위에 붙음(설계 7장 F1).
        // 최대 392px = 머리줄 40 + 8줄: 할 일 카드(탭 44 + 머리줄 + 7줄)와 높이가 같아 두 카드 아래가 맞음
        <div className="max-h-98 overflow-auto">
            <table aria-label={label} aria-busy={rows === undefined} className="w-full table-fixed border-collapse">
                <thead className="sticky top-0 bg-divider">
                    <tr>
                        {columns.map((col) => (
                            <th
                                key={col.key}
                                scope="col"
                                style={{ width: col.width }}
                                className={`h-10 ${CELL_X} truncate text-caption-strong text-text-secondary ${
                                    col.align === 'right' ? 'text-right' : 'text-left'
                                }`}
                            >
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {rows
                        ? rows.map((row) => (
                              <tr key={rowKey(row)}>
                                  {columns.map((col) => (
                                      <td
                                          key={col.key}
                                          className={`h-11 truncate border-b border-divider ${CELL_X} ${
                                              col.tone ? TONE[col.tone] : 'text-body text-text'
                                          } ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                                      >
                                          {col.render(row)}
                                      </td>
                                  ))}
                              </tr>
                          ))
                        : // 받는 중: 회색 줄(Figma CM-09, DataTable과 같은 모양)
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
