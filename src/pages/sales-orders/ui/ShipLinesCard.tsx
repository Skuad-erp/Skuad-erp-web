// SO-03 '출고 품목' 카드 — 부품, 단위, 출고 수량, 현재고, 출고 후(화면 명세 SO-03, Figma 18:755).
// 출고 수량 = 요청 수량 전량, 읽기 전용(FR-SO-09, AC-20). 현재고 = 상세의 출고 창고 가용 재고(무예약 D-18, 별도 호출 없음 — 12/1 Sales 합의).
// SO-02 품목 표(SalesOrderLinesCard)와 열이 거의 달라(돈 열 없음, 출고 후 열) 따로 둠(SO-03 설계 결정 ⑫).
// 받는 상세는 늘 승인됨(출고 전)이라 현재고에서 빼서 남는 수를 셈 — 출고 뒤 상세는 이미 줄어든 값이라 다시 빼면 틀림(그래서 화면이
// 승인됨일 때만 이 카드를 그림)
import type { SalesOrderDetail, SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { fromWarehouseLabel } from '../model/salesOrderDetail'
import { Card, UnitChip } from './detailParts'

// 음수 앞은 '−'(U+2212, SO-02 차이 열과 같은 표기)
const signed = (value: number) => (value < 0 ? `−${formatNumber(-value)}` : formatNumber(value))

export function ShipLinesCard({ order }: { order: SalesOrderDetail }) {
    return (
        <Card
            title="출고 품목"
            badge={`${order.lines.length}품목`}
            hint={`출고 수량은 요청 수량 전량이고, 현재고는 ${fromWarehouseLabel(order)} 값으로 화면을 연 때 기준이에요`}
        >
            <table className="w-full table-fixed border-collapse">
                <colgroup>
                    <col />
                    <col className="w-20" />
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-56" />
                </colgroup>
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        <th scope="col" className="text-center font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-right font-normal">
                            출고 수량
                        </th>
                        <th scope="col" className="text-right font-normal">
                            현재고
                        </th>
                        <th scope="col" className="pr-6 text-right font-normal">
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

// 남는 수가 음수면(현재고 < 출고 수량) 그 줄의 현재고와 출고 후를 빨강 — 위 부족 띠와 [출고 확정] 잠금의 이유를 줄에서도 보이게. 0은 정상.
// 현재고가 null(서버가 아직 못 줌, 신다솔 ⑯)이면 현재고와 출고 후 모두 "—"(부족을 모르니 잠그지 않고 출고 409가 알려 줌)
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
            <td className="text-center">
                <UnitChip unit={line.unit} />
            </td>
            <td className="text-right text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
            <td className={`text-right ${short ? 'text-body-strong text-danger' : 'text-body text-text'}`}>
                {available === null ? <span className="text-text-hint">—</span> : formatNumber(available)}
            </td>
            <td className="pr-6 text-right">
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
