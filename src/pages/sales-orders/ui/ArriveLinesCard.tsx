// SO-06 '도착 품목 확인' 카드 — 부품, 단위, 출고 수량, 도착 수량(입력), 차이, 상태(화면 명세 SO-06, Figma 18:811).
// 출고 수량 = 요청 수량 전량(FR-SO-09, AC-20). 도착 수량 처음 값은 출고 수량이고, 바꿀 때마다 차이, 상태, 칩이 바로 바뀜
// (차이는 부모가 useWatch로 한 번 세어 내려 줌 — 사유 칸 잠금과 같은 값을 쓰게).
// SO-03 출고 품목 표(ShipLinesCard)와 열이 달라(입력 칸, 차이, 상태) 따로 둠. 표 아래 합계 줄은 안 만듦(SO-06 설계 결정 ⑦)
import { Controller, type Control } from 'react-hook-form'
import type { SalesOrderDetail, SalesOrderLine } from '@/shared/api'
import { formatNumber } from '@/shared/lib'
import { StatusDot } from '@/shared/ui'
import type { ArriveFormValues } from '../model/arriveForm'
import { Card, UnitChip } from './detailParts'
import { DifferenceText } from './SalesOrderLinesCard'

type ArriveLinesCardProps = {
    order: SalesOrderDetail // 출고됨
    control: Control<ArriveFormValues>
    differences: readonly (number | null)[] // 줄 차이(도착 − 출고), 셀 수 없으면 null — 상세 줄 순서
    differenceCount: number
    fixed: boolean // 결과를 모른 도착의 수량으로 고정 — 읽기 전용(SO-06 설계 결정 ⑤)
}

export function ArriveLinesCard({ order, control, differences, differenceCount, fixed }: ArriveLinesCardProps) {
    return (
        <Card
            title="도착 품목 확인"
            badge={`${order.lines.length}품목`}
            warningBadge={differenceCount > 0 ? `차이 ${differenceCount}품목` : undefined}
            hint="출고 수량으로 채워 두었어요. 직접 세어 보고 고쳐 주세요(0부터 출고 수량까지)"
        >
            <table className="w-full table-fixed border-collapse">
                <colgroup>
                    <col />
                    <col className="w-20" />
                    <col className="w-28" />
                    <col className="w-52" />
                    <col className="w-24" />
                    <col className="w-36" />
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
                        <th scope="col" className="pr-4 text-right font-normal">
                            도착 수량
                        </th>
                        <th scope="col" className="text-right font-normal">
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
    index: number // 양식 줄 번호 = 상세 줄 번호(arriveForm 주석)
    control: Control<ArriveFormValues>
    difference: number | null
    fixed: boolean
}

// 차이가 있는 줄은 도착 수량 칸 테두리를 주황으로 강조하고 상태 칸에 "차이 발생"(명세 SO-06, Figma 18:811). 차이 없는 줄의 상태는 빈칸
// (SO-06 설계 결정 ④). 칸에 오류가 있으면 빨간 테두리와 칸 아래 문구가 먼저(차이 강조보다 고칠 일이 먼저라서)
function ArriveLineRow({ line, index, control, difference, fixed }: ArriveLineRowProps) {
    const differs = difference !== null && difference !== 0
    return (
        <tr className="h-14 border-b border-divider last:border-b-0">
            <td className="truncate py-2 pl-6">
                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
            </td>
            <td className="text-center">
                <UnitChip unit={line.unit} />
            </td>
            <td className="text-right text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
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
                                // 숫자만 남김(SO-05 요청 수량 칸과 같은 방식). 15자리 — JS가 정확히 다루는 정수 한계
                                onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ''))}
                                inputMode="numeric"
                                maxLength={15}
                                readOnly={fixed}
                                aria-label={`${line.itemName} 도착 수량`}
                                aria-invalid={fieldState.invalid || undefined}
                                aria-describedby={fieldState.error ? `${field.name}-error` : undefined}
                                className={`h-10 w-full rounded-md border px-3.5 text-right text-body text-text outline-none ${fixed ? 'bg-surface-readonly' : 'bg-white'} ${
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
            <td className="text-right text-body">{difference === null ? <span className="text-text-hint">—</span> : <DifferenceText value={difference} />}</td>
            <td className="pr-6 pl-8">{differs && <StatusDot tone="warning">차이 발생</StatusDot>}</td>
        </tr>
    )
}
