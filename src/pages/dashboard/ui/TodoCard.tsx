// DA-01 할 일 카드: 승인 대기, 출고 대기 탭마다 최신 7건. 숫자 상자와 같은 키라 요청은 한 번만 감
// 제목 줄 자리를 탭이 차지해서 Card(제목 줄이 있는 카드)를 안 씀
import { useState } from 'react'
import { Link } from 'react-router'
import { useSalesDashboard, type SalesOrderWaiting } from '@/shared/api'
import { Tabs } from '@/shared/ui'
import { TODO_TAB_TEXT, TODO_TABS, useBranchName, type TodoTab } from '../model/dashboard'
import { DashboardTable, type DashboardColumn } from './DashboardTable'

export function TodoCard() {
    const sales = useSalesDashboard()
    const branchName = useBranchName()
    const [tab, setTab] = useState<TodoTab>('REQUESTED')
    const text = TODO_TAB_TEXT[tab]

    // 다시 받기가 실패해도 보던 줄을 둠
    const data = sales.data
    const rows = data ? (tab === 'REQUESTED' ? data.requestedOrders : data.approvedOrders) : undefined
    const failed = !data && sales.isError

    // 넘치면 품목만 말줄임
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
        // 승인일 없는 시드는 null
        { key: 'date', header: text.dateHeader, tone: 'muted', width: 112, render: (row) => row.referenceDate ?? '—' },
    ]

    return (
        <section aria-label="할 일" className="rounded-lg border border-divider bg-white">
            <Tabs
                label="할 일"
                tabs={TODO_TABS}
                value={tab}
                onChange={setTab}
                aside={<p className="text-caption text-text-secondary">최신 7건</p>}
            >
                <DashboardTable
                    label={`${tab === 'REQUESTED' ? '승인 대기' : '출고 대기'} 발주 요청`}
                    columns={columns}
                    rows={rows}
                    rowKey={(row) => row.soNumber}
                    empty={text.empty}
                    error={failed ? { title: '할 일을 불러오지 못했습니다', onRetry: () => void sales.refetch() } : undefined}
                />
            </Tabs>
        </section>
    )
}
