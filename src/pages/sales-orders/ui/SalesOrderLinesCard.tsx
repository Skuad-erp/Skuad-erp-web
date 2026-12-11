// SO-02 '요청 품목' 카드 — 열은 상태 · 소속에 따라 바뀜(화면 명세 SO-02 · Figma "SO-02 상태 · 본사 · 출고됨" · "… 도착완료").
// 요청됨 · 승인됨: 요청 수량(+ 본사는 출고 창고 가용 재고) / 출고됨: 출고 수량 / 도착완료: 출고 · 도착 · 차이 + '차이 n품목' 칩.
// 거절됨 · 취소됨은 요청 수량만(조회만). 품목 표는 본사 · 지점이 같음 — 가용 재고만 본사(승인 판단용)
import type { ReactNode } from 'react'
import type { SalesOrderDetail, SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { differenceOf, fromWarehouseLabel, quantityByUnit } from '../model/salesOrderDetail'
import { UnitChip } from './detailParts'

type Column = { key: string; header: string; width: string; render: (line: SalesOrderLine) => ReactNode }

export function SalesOrderLinesCard({ order, isHq }: { order: SalesOrderDetail; isHq: boolean }) {
    const { status, lines } = order
    const shipped = status === 'SHIPPED' || status === 'RECEIVED'
    const received = status === 'RECEIVED'
    const open = status === 'REQUESTED' || status === 'APPROVED'
    const showAvailable = isHq && open
    const differenceCount = received ? lines.filter((line) => differenceOf(line) !== 0).length : 0

    const columns: Column[] = [
        { key: 'unit', header: '단위', width: 'w-20', render: (line) => <UnitChip unit={line.unit} /> },
        {
            key: 'quantity',
            header: shipped ? '출고 수량' : '요청 수량', // 출고 수량 = 요청 수량 전량(FR-SO-09, AC-20)
            width: 'w-28',
            render: (line) => <span className="text-body-strong text-text">{formatNumber(line.orderedQuantity)}</span>,
        },
        ...(showAvailable
            ? [
                  {
                      key: 'available',
                      header: '가용 재고',
                      width: 'w-28',
                      // 부족(가용 < 요청)은 빨강 — 승인 버튼이 막히는 이유를 줄에서도 보이게(화면 명세 '부족 품목 강조').
                      // 서버가 아직 못 주면(null, 신다솔 ⑯) "—"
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
                      width: 'w-28',
                      // 출고와 다르면 주황(화면 명세 SO-02 도착완료 '도착 수량 color/warning')
                      render: (line: SalesOrderLine) => (
                          <span className={differenceOf(line) !== 0 ? 'text-body-strong text-warning' : 'text-body text-text'}>
                              {formatNumber(line.receivedQuantity ?? 0)}
                          </span>
                      ),
                  },
                  {
                      key: 'difference',
                      header: '차이',
                      width: 'w-24',
                      render: (line: SalesOrderLine) => <DifferenceText value={differenceOf(line) ?? 0} />,
                  },
              ]
            : []),
        { key: 'unitPrice', header: '단가 (원)', width: 'w-32', render: (line) => formatNumber(line.unitPrice) },
        {
            key: 'amount',
            header: '금액 (원)',
            width: 'w-36',
            render: (line) => <span className="text-body-strong text-text">₩{formatNumber(line.lineAmount)}</span>,
        },
    ]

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
                <p className="ml-auto text-caption text-text-secondary">{linesHint(order, showAvailable)}</p>
            </div>

            <table className="w-full table-fixed border-collapse">
                <colgroup>
                    <col />
                    {columns.map((col) => (
                        <col key={col.key} className={col.width} />
                    ))}
                </colgroup>
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        {columns.map((col, i) => (
                            <th
                                key={col.key}
                                scope="col"
                                className={`font-normal ${col.key === 'unit' ? 'text-center' : 'text-right'} ${i === columns.length - 1 ? 'pr-6' : ''}`}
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
                                <td
                                    key={col.key}
                                    className={`text-body text-text ${col.key === 'unit' ? 'text-center' : 'text-right'} ${
                                        i === columns.length - 1 ? 'pr-6' : ''
                                    }`}
                                >
                                    {col.render(line)}
                                </td>
                            ))}
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* 아래 줄 — 품목 수 · 단위별 합계(단위가 섞이면 따로 — 공통 규칙 '총 수량 표기') · 총 금액(Figma 출고됨) */}
            <div className="flex h-12 items-center justify-between px-6">
                <p className="text-caption text-text-secondary">{linesSummary(order)}</p>
                <p className="flex items-baseline gap-2">
                    <span className="text-caption text-text-secondary">총 금액</span>
                    <span className="text-heading text-text">₩{formatNumber(order.totalAmount)}</span>
                </p>
            </div>
        </section>
    )
}

// 차이 — 음수는 빨강(화면 명세 '음수 차이 color/danger'), 0은 보조색. 빼기는 '−'(U+2212, 이동 이력과 같은 표기)
// SO-06 도착 품목 표도 같은 표기로 씀(입력에 따라 바뀌는 차이)
export function DifferenceText({ value }: { value: number }) {
    if (value === 0) return <span className="text-text-secondary">0</span>
    return <span className={`text-body-strong ${value < 0 ? 'text-danger' : 'text-text'}`}>{value > 0 ? '+' : '−'}{formatNumber(Math.abs(value))}</span>
}

// 카드 오른쪽 안내 — 출고됨은 Figma 문구 그대로, 나머지는 웹이 정함(12/9 SO-02 결정 ④, docs/fe-screen-spec.md SO-02)
function linesHint(order: SalesOrderDetail, showAvailable: boolean) {
    if (showAvailable) return `가용 재고 = ${fromWarehouseLabel(order)} 현재고 · 화면을 연 때 값이에요`
    switch (order.status) {
        case 'REQUESTED':
        case 'APPROVED':
            return '승인 · 출고 수량은 요청 수량 전량이에요'
        case 'SHIPPED':
            return '출고 수량 = 요청 수량 전량 · 도착 수량은 도착 확인 뒤에 보여요'
        case 'RECEIVED':
            return '출고 수량 = 요청 수량 전량 · 도착 수량만 지점 재고에 더해졌어요'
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
