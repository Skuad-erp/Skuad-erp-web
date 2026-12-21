// SO-03 '출고 품목' 카드. 현재고는 상세의 출고 창고 가용 재고
// 출고 뒤 상세는 이미 줄어든 값이라 다시 빼면 틀려서, 승인됨일 때만 이 카드를 그림
import { useWarehouseName, type SalesOrderDetail, type SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { Card, ColGroup, UnitChip, useColumnWidths } from '@/shared/ui'

// 음수 앞은 U+2212 빼기 기호
const signed = (value: number) => (value < 0 ? `−${formatNumber(-value)}` : formatNumber(value))

// 부품, 단위, 출고 수량, 현재고, 출고 후. 1440 기준 폭이고 넓은 화면에서는 모든 열이 비율대로 늘어남(12/21)
const COLUMN_WIDTHS = [{ width: 280 }, { width: 80 }, { width: 112 }, { width: 112 }, { width: 224 }]

export function ShipLinesCard({ order }: { order: SalesOrderDetail }) {
    const fromName = useWarehouseName()(order.fromWarehouseCode)
    const { tableRef, minWidth, widths } = useColumnWidths(COLUMN_WIDTHS)
    return (
        <Card
            title="출고 품목"
            badge={`${order.lines.length}품목`}
            hint={`요청 수량 전량 출고, 현재고는 ${fromName} 기준`}
        >
            <table ref={tableRef} className="w-full table-fixed border-collapse" style={{ minWidth }}>
                <ColGroup widths={widths} />
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        <th scope="col" className="text-left font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-left font-normal">
                            출고 수량
                        </th>
                        <th scope="col" className="text-left font-normal">
                            현재고
                        </th>
                        <th scope="col" className="pr-6 text-left font-normal">
                            출고 후
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {order.lines.map((line) => (
                        <ShipLineRow key={line.lineNo} line={line} />
                    ))}
                </tbody>
            </table>
        </Card>
    )
}

// 남는 수가 음수면 현재고와 출고 후를 빨강(잠금 이유를 줄에서도 보이게)
// 현재고가 null이면 둘 다 빈 표시(부족을 모르니 잠그지 않고 출고 409가 알려 줌)
function ShipLineRow({ line }: { line: SalesOrderLine }) {
    const available = line.availableQuantity
    const remaining = available === null ? null : available - line.orderedQuantity
    const short = remaining !== null && remaining < 0
    return (
        <tr className="h-14 border-b border-divider last:border-b-0">
            <td className="truncate pl-6">
                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
            </td>
            <td className="text-left">
                <UnitChip unit={line.unit} />
            </td>
            <td className="text-left text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
            <td className={`text-left ${short ? 'text-body-strong text-danger' : 'text-body text-text'}`}>
                {available === null ? <span className="text-text-hint">—</span> : formatNumber(available)}
            </td>
            <td className="pr-6 text-left">
                {available === null || remaining === null ? (
                    <span className="text-text-hint">—</span>
                ) : (
                    <>
                        <span className="text-caption text-text-secondary">
                            {formatNumber(available)} − {formatNumber(line.orderedQuantity)} →{' '}
                        </span>
                        <span className={`text-body-strong ${short ? 'text-danger' : 'text-text'}`}>{signed(remaining)}</span>
                    </>
                )}
            </td>
        </tr>
    )
}
