// SO-02 '요청 품목' 카드. 열은 상태에 따라 바뀌고, 가용 재고 열만 본사용(승인 판단)
import type { ReactNode } from 'react'
import { useWarehouseName, type SalesOrderDetail, type SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { ColGroup, UnitChip, useColumnWidths } from '@/shared/ui'
import { differenceOf, quantityByUnit } from '../model/salesOrderDetail'

// align: 금액 칸만 오른쪽(12/21, 목록 표와 같음)
type Column = { key: string; header: string; width: number; align?: 'right'; render: (line: SalesOrderLine) => ReactNode }

// 부품(이름과 SKU 두 줄) 열의 1440 기준 폭. SO-03, SO-06, PO-03 품목 표와 같음
const PART_WIDTH = 280

export function SalesOrderLinesCard({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    const { status, lines } = order
    const shipped = status === 'SHIPPED' || status === 'RECEIVED'
    const received = status === 'RECEIVED'
    const open = status === 'REQUESTED' || status === 'APPROVED'
    const showAvailable = isHq && open
    const fromName = useWarehouseName()(order.fromWarehouseCode) // 안내 글의 출고 창고 이름
    const differenceCount = received ? lines.filter((line) => differenceOf(line) !== 0).length : 0

    const columns: Column[] = [
        { key: 'unit', header: '단위', width: 80, render: (line) => <UnitChip unit={line.unit} /> },
        {
            key: 'quantity',
            header: shipped ? '출고 수량' : '요청 수량', // 출고 수량은 요청 수량 전량
            width: 112,
            render: (line) => <span className="text-body-strong text-text">{formatNumber(line.orderedQuantity)}</span>,
        },
        ...(showAvailable
            ? [
                  {
                      key: 'available',
                      header: '가용 재고',
                      width: 112,
                      // 부족은 빨강(승인이 막히는 이유를 줄에서도 보이게). null이면 빈 표시
                      render: (line: SalesOrderLine) =>
                          line.availableQuantity === null ? (
                              <span className="text-text-hint">—</span>
                          ) : (
                              <span className={line.availableQuantity < line.orderedQuantity ? 'text-body-strong text-danger' : 'text-body text-text'}>
                                  {formatNumber(line.availableQuantity)}
                              </span>
                          ),
                  },
              ]
            : []),
        ...(received
            ? [
                  {
                      key: 'received',
                      header: '도착 수량',
                      width: 112,
                      // 출고와 다르면 주황
                      render: (line: SalesOrderLine) => (
                          <span className={differenceOf(line) !== 0 ? 'text-body-strong text-warning' : 'text-body text-text'}>
                              {formatNumber(line.receivedQuantity ?? 0)}
                          </span>
                      ),
                  },
                  {
                      key: 'difference',
                      header: '차이',
                      width: 96,
                      render: (line: SalesOrderLine) => <DifferenceText value={differenceOf(line) ?? 0} />,
                  },
              ]
            : []),
        { key: 'unitPrice', header: '단가 (원)', width: 128, align: 'right', render: (line) => formatNumber(line.unitPrice) },
        {
            key: 'amount',
            header: '금액 (원)',
            width: 144,
            align: 'right',
            render: (line) => <span className="text-body-strong text-text">{formatNumber(line.lineAmount)}</span>,
        },
    ]
    // 부품 열은 따로 그려서 앞에 붙임. 너비는 1440 기준이고 넓은 화면에서는 모든 열이 비율대로 늘어남(12/21)
    const { tableRef, minWidth, widths } = useColumnWidths([{ width: PART_WIDTH }, ...columns])
    // 오른쪽 맞춤 칸과 끝 칸은 오른쪽 여백 24. 단가가 옆 칸에 붙지 않고, 금액 끝이 아래 총 금액 끝과 맞음
    const cellClass = (col: Column, i: number) =>
        `${col.align === 'right' ? 'text-right' : 'text-left'} ${col.align === 'right' || i === columns.length - 1 ? 'pr-6' : ''}`

    return (
        <section aria-labelledby="so-lines-title" className="rounded-lg border border-divider bg-white">
            <div className="flex h-13 items-center gap-2 border-b border-divider px-6">
                <h2 id="so-lines-title" className="text-body-strong text-text">
                    요청 품목
                </h2>
                <span className="rounded bg-surface-subtle px-2 py-0.5 text-label text-text-secondary">{lines.length}품목</span>
                {differenceCount > 0 && (
                    <span className="rounded border border-warning px-2 py-px text-label text-warning">차이 {differenceCount}품목</span>
                )}
                <p className="ml-auto text-caption text-text-secondary">{linesHint(order, showAvailable, fromName)}</p>
            </div>

            <table ref={tableRef} className="w-full table-fixed border-collapse" style={{ minWidth }}>
                <ColGroup widths={widths} />
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        {columns.map((col, i) => (
                            <th
                                key={col.key}
                                scope="col"
                                className={`font-normal ${cellClass(col, i)}`}
                            >
                                {col.header}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {lines.map((line) => (
                        <tr key={line.lineNo} className="h-14 border-b border-divider">
                            <td className="truncate pl-6">
                                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
                            </td>
                            {columns.map((col, i) => (
                                <td key={col.key} className={`text-body text-text ${cellClass(col, i)}`}>
                                    {col.render(line)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>

            <div className="flex h-12 items-center justify-between px-6">
                <p className="text-caption text-text-secondary">{linesSummary(order)}</p>
                <p className="flex items-baseline gap-2">
                    <span className="text-caption text-text-secondary">총 금액 (원)</span>
                    <span className="text-heading text-text">{formatNumber(order.totalAmount)}</span>
                </p>
            </div>
        </section>
    )
}

// 음수는 빨강, 0은 보조색. 빼기 기호는 U+2212
export function DifferenceText({ value }: { value: number }) {
    if (value === 0) return <span className="text-text-secondary">0</span>
    return <span className={`text-body-strong ${value < 0 ? 'text-danger' : 'text-text'}`}>{value > 0 ? '+' : '−'}{formatNumber(Math.abs(value))}</span>
}

// 카드 오른쪽 안내
function linesHint(order: SalesOrderDetail, showAvailable: boolean, fromName: string) {
    if (showAvailable) return `가용 재고는 ${fromName} 현재고 기준`
    switch (order.status) {
        case 'REQUESTED':
        case 'APPROVED':
            return '승인, 출고 수량은 요청 수량 전량'
        case 'SHIPPED':
            return '도착 수량은 도착 확인 후 표시'
        case 'RECEIVED':
            return '도착 수량만 지점 재고에 반영'
        default:
            return ''
    }
}

function linesSummary(order: SalesOrderDetail) {
    const { status, lines } = order
    const head = `총 ${lines.length}품목`
    if (status === 'SHIPPED') return `${head} · 출고 ${quantityByUnit(lines, (l) => l.orderedQuantity)} · 도착 확인 전`
    if (status === 'RECEIVED') {
        const received = quantityByUnit(lines, (l) => l.receivedQuantity ?? 0)
        const hasDifference = lines.some((l) => differenceOf(l) !== 0)
        return `${head} · 출고 ${quantityByUnit(lines, (l) => l.orderedQuantity)} · 도착 ${received}${hasDifference ? '' : ' · 차이 없음'}`
    }
    return `${head} · 요청 ${quantityByUnit(lines, (l) => l.orderedQuantity)}`
}
