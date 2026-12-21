// SO-05 요청 품목 한 줄. 줄마다 단건 재고를 불러야 해서 컴포넌트로 뺌(훅은 반복문 안에서 못 부름)
import { Controller, useWatch, type Control } from 'react-hook-form'
import { IconX } from '@tabler/icons-react'
import { ItemPicker } from '@/features/item-picker'
import { useSingleStock } from '@/shared/api'
import { formatNumber, lineAmount } from '@/shared/lib'
import { toPricedLine, type RequestForm } from '../model/requestForm'

type RequestLineRowProps = {
    index: number
    control: Control<RequestForm>
    warehouseCode: string // 자기 지점 창고(로그인 소속 코드)
    pickedSkus: readonly string[] // 부품 검색 상자가 다른 줄에서 고른 것을 '담김'으로 보임
    onRemove: () => void
}

export function RequestLineRow({ index, control, warehouseCode, pickedSkus, onRemove }: RequestLineRowProps) {
    const item = useWatch({ control, name: `lines.${index}.item` })
    const quantity = useWatch({ control, name: `lines.${index}.quantity` })
    // 참고 숫자라 실패해도 그 줄만 빈 표시, 제출은 막지 않음. 403, 404면 훅이 null로 비움
    const stock = useSingleStock(warehouseCode, item?.sku)
    const no = index + 1

    const current = item ? stock.data?.currentQuantity : undefined
    const safety = item ? stock.data?.safetyStock : undefined
    const known = current !== undefined && safety !== undefined
    // 현재고가 안전재고보다 적으면 주황, 요청 수량을 더해도 적으면 회색 안내. 둘 다 막지 않음
    const low = known && current < safety
    const recover = known && current + (Number(quantity) || 0) < safety
    const amount = lineAmount(toPricedLine({ item, quantity }))

    return (
        <tr className="h-14 border-b border-divider">
            <td className="pl-6">
                <Controller
                    control={control}
                    name={`lines.${index}.item`}
                    // 부품 오류는 서버 400만. 칸은 빨간 테두리, 문구는 화면이 토스트로
                    render={({ field, fieldState }) => (
                        <ItemPicker
                            ref={field.ref}
                            value={field.value}
                            onChange={field.onChange}
                            pickedSkus={pickedSkus}
                            label={`${no}번째 줄 부품`}
                            invalid={fieldState.invalid}
                            // 열 폭을 채움(고정 폭이면 좁은 창에서 옆 칸으로 넘침)
                            className="w-full"
                        />
                    )}
                />
            </td>
            <td className="pl-6">
                {/* 단위는 부품을 고르면 그 부품의 단위(바꿀 수 없음) */}
                <span className="flex h-6 w-14 items-center justify-center rounded bg-surface-subtle text-caption text-text-secondary">
                    {item?.unit ?? '—'}
                </span>
            </td>
            <td className="pl-6">
                <Controller
                    control={control}
                    name={`lines.${index}.quantity`}
                    // 표 줄이라 문구 자리가 없어 빨간 테두리만. 이유는 화면 읽기 프로그램만 읽음
                    render={({ field, fieldState }) => (
                        <>
                        <input
                            ref={field.ref}
                            name={field.name}
                            value={field.value}
                            onBlur={field.onBlur}
                            // 숫자만 남김. maxLength를 두면 숫자만 남기기 전 글자 수로 잘려 붙여 넣은 쉼표 숫자가 다른 수가 됨
                            // 상한은 스키마가 검사
                            onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ''))}
                            inputMode="numeric"
                            placeholder="수량"
                            aria-label={`${no}번째 줄 요청 수량`}
                            aria-invalid={fieldState.invalid || undefined}
                            aria-describedby={fieldState.error ? `${field.name}-error` : undefined}
                            className={`h-10 w-30 rounded-md border bg-white px-3.5 text-body text-text outline-none placeholder:text-text-hint ${
                                fieldState.invalid ? 'border-danger' : 'border-border-input focus:border-primary'
                            }`}
                        />
                        {fieldState.error && (
                            <span id={`${field.name}-error`} className="sr-only">
                                {fieldState.error.message}
                            </span>
                        )}
                        </>
                    )}
                />
            </td>
            <td className={`pl-6 text-left text-body ${!known ? 'text-text-hint' : low ? 'text-warning' : 'text-text'}`}>
                {known ? formatNumber(current) : '—'}
            </td>
            <td className={`pl-6 text-left text-body ${known ? 'text-text' : 'text-text-hint'}`}>{known ? formatNumber(safety) : '—'}</td>
            <td className="pl-6 text-caption whitespace-nowrap text-text-hint">{recover && '안전재고 회복 권장'}</td>
            {/* 고른 순간의 단가라 예상 값이고 확정은 제출 때 서버가 함 */}
            <td className={`pl-6 text-right text-body ${item ? 'text-text' : 'text-text-hint'}`}>
                {item ? formatNumber(item.unitPrice) : '—'}
            </td>
            {/* 아주 큰 금액이 삭제 버튼과 겹치지 않게 말줄임(화면 읽기 프로그램은 전체를 읽음). 단가와 함께 오른쪽 맞춤(12/21) */}
            <td className="truncate pr-4 pl-6 text-right">
                {amount === null ? (
                    <span className="text-body text-text-hint">—</span>
                ) : (
                    <span className="text-body-strong text-text">{formatNumber(amount)}</span>
                )}
            </td>
            <td className="pr-6 text-right">
                <button
                    type="button"
                    onClick={onRemove}
                    aria-label={`${no}번째 줄 삭제`}
                    className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-divider text-text-secondary"
                >
                    <IconX size={16} aria-hidden />
                </button>
            </td>
        </tr>
    )
}
