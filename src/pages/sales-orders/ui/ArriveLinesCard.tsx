// SO-06 '도착 품목 확인' 카드. 차이는 사유 칸 잠금과 같은 값을 쓰게 부모가 한 번 세어 내려 줌
import { Controller, type Control } from 'react-hook-form'
import type { SalesOrderDetail, SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { Card, ColGroup, StatusDot, UnitChip, useColumnWidths } from '@/shared/ui'
import type { ArriveFormValues } from '../model/arriveForm'
import { DifferenceText } from './SalesOrderLinesCard'

type ArriveLinesCardProps = {
    order: SalesOrderDetail // 출고됨
    control: Control<ArriveFormValues>
    differences: readonly (number | null)[] // 상세 줄 순서, 셀 수 없으면 null
    differenceCount: number
    fixed: boolean // 결과를 모른 도착의 수량으로 고정(읽기 전용)
}

// 부품, 단위, 출고 수량, 도착 수량, 차이, 상태. 1440 기준 폭이고 넓은 화면에서는 입력칸 말고 비율대로 늘어남(12/21)
const COLUMN_WIDTHS = [{ width: 280 }, { width: 80 }, { width: 112 }, { width: 208, fixed: true }, { width: 96 }, { width: 144 }]

export function ArriveLinesCard({ order, control, differences, differenceCount, fixed }: ArriveLinesCardProps) {
    const { tableRef, minWidth, widths } = useColumnWidths(COLUMN_WIDTHS)
    return (
        <Card
            title="도착 품목 확인"
            badge={`${order.lines.length}품목`}
            warningBadge={differenceCount > 0 ? `차이 ${differenceCount}품목` : undefined}
            hint="출고 수량으로 미리 입력, 실제 받은 수량으로 수정"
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
                        <th scope="col" className="pr-4 text-left font-normal">
                            도착 수량
                        </th>
                        <th scope="col" className="text-left font-normal">
                            차이
                        </th>
                        <th scope="col" className="pr-6 pl-8 text-left font-normal">
                            상태
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {order.lines.map((line, index) => (
                        <ArriveLineRow
                            key={line.lineNo}
                            line={line}
                            index={index}
                            control={control}
                            difference={differences[index] ?? null}
                            fixed={fixed}
                        />
                    ))}
                </tbody>
            </table>
        </Card>
    )
}

type ArriveLineRowProps = {
    line: SalesOrderLine
    index: number // 양식 줄 번호와 상세 줄 번호가 같음
    control: Control<ArriveFormValues>
    difference: number | null
    fixed: boolean
}

// 차이가 있는 줄은 칸 테두리를 주황으로. 오류가 있으면 빨간 테두리가 먼저(고칠 일이 먼저라서)
function ArriveLineRow({ line, index, control, difference, fixed }: ArriveLineRowProps) {
    const differs = difference !== null && difference !== 0
    return (
        <tr className="h-14 border-b border-divider last:border-b-0">
            <td className="truncate py-2 pl-6">
                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
            </td>
            <td className="text-left">
                <UnitChip unit={line.unit} />
            </td>
            <td className="text-left text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
            <td className="py-2 pr-4 pl-8">
                <Controller
                    control={control}
                    name={`lines.${index}.receivedQuantity`}
                    render={({ field, fieldState }) => (
                        <>
                            <input
                                ref={field.ref}
                                name={field.name}
                                value={field.value}
                                onBlur={field.onBlur}
                                // 숫자만 남김. 15자리는 JS가 정확히 다루는 정수 한계
                                onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ''))}
                                inputMode="numeric"
                                maxLength={15}
                                readOnly={fixed}
                                aria-label={`${line.itemName} 도착 수량`}
                                aria-invalid={fieldState.invalid || undefined}
                                aria-describedby={fieldState.error ? `${field.name}-error` : undefined}
                                className={`h-10 w-full rounded-md border px-3.5 text-body text-text outline-none ${fixed ? 'bg-surface-readonly' : 'bg-white'} ${
                                    fieldState.invalid ? 'border-danger' : differs ? 'border-warning' : 'border-border-input focus:border-primary'
                                }`}
                            />
                            {fieldState.error && (
                                <p id={`${field.name}-error`} className="mt-1 text-caption text-danger">
                                    {fieldState.error.message}
                                </p>
                            )}
                        </>
                    )}
                />
            </td>
            <td className="text-body">{difference === null ? <span className="text-text-hint">—</span> : <DifferenceText value={difference} />}</td>
            <td className="pr-6 pl-8">{differs && <StatusDot tone="warning">차이 발생</StatusDot>}</td>
        </tr>
    )
}
