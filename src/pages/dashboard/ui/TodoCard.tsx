// DA-01 할 일 카드: 승인 대기, 출고 대기 탭마다 최신 7건(FR-SO-14). 판매 대시보드 하나로 두 탭을 그림.
// 숫자 상자(승인 대기 SO, 출고 대기 SO)와 같은 조회라 TanStack Query가 요청을 한 번만 보냄(같은 키)
import { useState } from 'react'
import { Link } from 'react-router'
import { useSalesDashboard, type SalesOrderWaiting } from '@/shared/api'
import { Card, Tabs } from '@/shared/ui'
import { TODO_TAB_TEXT, TODO_TABS, useBranchName, type TodoTab } from '../model/dashboard'
import { DashboardTable, type DashboardColumn } from './DashboardTable'

export function TodoCard() {
    const sales = useSalesDashboard()
    const branchName = useBranchName()
    const [tab, setTab] = useState<TodoTab>('REQUESTED')
    const text = TODO_TAB_TEXT[tab]

    // 데이터 → 오류 → 로딩(KpiTile과 같은 순서): 다시 받기가 실패해도 보던 줄을 둠
    const data = sales.data
    const rows = data ? (tab === 'REQUESTED' ? data.requestedOrders : data.approvedOrders) : undefined
    const failed = !data && sales.isError

    // 열 이름은 SO-01 발주 목록과 같은 말(요청번호, 요청 지점). 너비는 카드 폭(1440 화면에서 약 570px)에 맞추고,
    // 첫 칸과 끝 칸은 바깥 여백 16px이 더 들어 번호와 날짜가 잘리지 않게 넉넉히. 넘치면 품목만 말줄임
    const columns: DashboardColumn<SalesOrderWaiting>[] = [
        {
            key: 'soNumber',
            header: '요청번호',
            tone: 'strong',
            width: 136,
            render: (row) => (
                <Link to={`/sales-orders/${row.soNumber}`} className="hover:underline">
                    {row.soNumber}
                </Link>
            ),
        },
        { key: 'branch', header: '요청 지점', width: 120, render: (row) => branchName(row.toWarehouseCode) },
        { key: 'items', header: '품목', render: (row) => row.itemSummary },
        // 승인일 없는 시드는 null(서버도 'NULLS LAST'로 다룸)
        { key: 'date', header: text.dateHeader, tone: 'muted', width: 112, render: (row) => row.referenceDate ?? '—' },
    ]

    return (
        <Card title="할 일" hint="최신 7건">
            <Tabs label="할 일" tabs={TODO_TABS} value={tab} onChange={setTab}>
                <DashboardTable
                    label={`${tab === 'REQUESTED' ? '승인 대기' : '출고 대기'} 발주 요청`}
                    columns={columns}
                    rows={rows}
                    rowKey={(row) => row.soNumber}
                    empty={text.empty}
                    error={failed ? { title: '할 일을 불러오지 못했습니다', onRetry: () => void sales.refetch() } : undefined}
                />
            </Tabs>
        </Card>
    )
}
