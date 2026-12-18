// 재고 부족 표. SO-02 승인과 SO-03 출고가 같이 쓰고 열 이름만 화면마다 다름
import { formatNumber } from '@/shared/lib'
import type { ShortageRow } from '../model/salesOrderDetail'

type ShortageLabels = { requested: string; available: string }
const SO02_LABELS: ShortageLabels = { requested: '요청 수량', available: '가용 재고' }

export function ShortageTable({ rows, labels = SO02_LABELS }: { rows: readonly ShortageRow[]; labels?: ShortageLabels }) {
    return (
        <table className="w-full table-fixed border-collapse bg-white">
            <caption className="sr-only">재고 부족 품목</caption>
            <thead className="bg-surface-subtle text-caption text-text-secondary">
                <tr className="h-9">
                    <th scope="col" className="pl-4 text-left font-normal">부품</th>
                    <th scope="col" className="w-30 text-right font-normal">{labels.requested}</th>
                    <th scope="col" className="w-30 pr-4 text-right font-normal">{labels.available}</th>
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={row.sku} className="h-11 border-t border-divider">
                        <td className="truncate pl-4 text-body">
                            <span className="text-body-strong text-text">{row.itemName}</span>
                            <span className="ml-2 text-caption text-text-secondary">{row.sku}</span>
                        </td>
                        <td className="text-right text-body text-text">{formatNumber(row.requestedQuantity)}</td>
                        <td className="pr-4 text-right text-body-strong text-danger">{formatNumber(row.availableQuantity)}</td>
                    </tr>
                ))}
            </tbody>
        </table>
    )
}
