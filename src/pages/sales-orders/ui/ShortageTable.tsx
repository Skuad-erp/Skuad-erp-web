// 재고 부족 표. SO-02 승인과 SO-03 출고가 같이 쓰고 열 이름만 화면마다 다름
import { formatNumber } from '@/shared/lib'
import { ColGroup, useColumnWidths } from '@/shared/ui'
import type { ShortageRow } from '../model/salesOrderDetail'

type ShortageLabels = { requested: string; available: string }
const SO02_LABELS: ShortageLabels = { requested: '요청 수량', available: '가용 재고' }
// 부품(이름 옆 SKU), 요청 수량, 가용 재고. 1440 기준 폭이고 넓으면 모든 열이 비율대로 늘어남(12/21)
const COLUMN_WIDTHS = [{ width: 360 }, { width: 120 }, { width: 120 }]

export function ShortageTable({ rows, labels = SO02_LABELS }: { rows: readonly ShortageRow[]; labels?: ShortageLabels }) {
    const { tableRef, minWidth, widths } = useColumnWidths(COLUMN_WIDTHS)
    return (
        <table ref={tableRef} className="w-full table-fixed border-collapse bg-white" style={{ minWidth }}>
            <caption className="sr-only">재고 부족 품목</caption>
            <ColGroup widths={widths} />
            <thead className="bg-surface-subtle text-caption text-text-secondary">
                <tr className="h-9">
                    <th scope="col" className="pl-4 text-left font-normal">부품</th>
                    <th scope="col" className="text-left font-normal">{labels.requested}</th>
                    <th scope="col" className="pr-4 text-left font-normal">{labels.available}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={row.sku} className="h-11 border-t border-divider">
                        <td className="truncate pl-4 text-body">
                            <span className="text-body-strong text-text">{row.itemName}</span>
                            <span className="ml-2 text-caption text-text-secondary">{row.sku}</span>
                        </td>
                        <td className="text-left text-body text-text">{formatNumber(row.requestedQuantity)}</td>
                        <td className="pr-4 text-left text-body-strong text-danger">{formatNumber(row.availableQuantity)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    )
}
