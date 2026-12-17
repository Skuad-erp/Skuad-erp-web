// SO-05 요청 품목 한 줄 — 부품, 단위, 요청 수량, 자기 지점 현재고, 안전재고, 안내, 단가와 금액(#64), 줄 삭제(Figma 18:699 요청 품목 카드).
// 줄마다 단건 재고를 불러야 해서 줄을 컴포넌트로 뺌 — 훅은 반복문 안에서 부를 수 없음
import { Controller, useWatch, type Control } from 'react-hook-form'
import { IconX } from '@tabler/icons-react'
import { ItemPicker } from '@/features/item-picker'
import { useSingleStock } from '@/shared/api'
import { formatNumber, lineAmount } from '@/shared/lib'
import { toPricedLine, type RequestForm } from '../model/requestForm'

type RequestLineRowProps = {
    index: number
    control: Control<RequestForm>
    warehouseCode: string // 자기 지점 창고 = 로그인 소속 코드(화면 명세 SO-05 '자기 지점 재고')
    pickedSkus: readonly string[] // 모든 줄에서 고른 SKU — 부품 검색 상자가 다른 줄 것을 '담김'으로
    onRemove: () => void
}

export function RequestLineRow({ index, control, warehouseCode, pickedSkus, onRemove }: RequestLineRowProps) {
    const item = useWatch({ control, name: `lines.${index}.item` })
    const quantity = useWatch({ control, name: `lines.${index}.quantity` })
    // 참고 숫자라 실패하면 그 줄만 "—", 제출은 막지 않음(⑦). 403 · 404면 훅이 null로 비움
    const stock = useSingleStock(warehouseCode, item?.sku)
    const no = index + 1

    const current = item ? stock.data?.currentQuantity : undefined
    const safety = item ? stock.data?.safetyStock : undefined
    const known = current !== undefined && safety !== undefined
    // 화면 명세 SO-05 — 현재고 < 안전재고면 주황 숫자, 현재고 + 요청 수량 < 안전재고면 회색 안내. 둘 다 막지 않음(FR-ST-05)
    const low = known && current < safety
    const recover = known && current + (Number(quantity) || 0) < safety
    const amount = lineAmount(toPricedLine({ item, quantity }))

    return (
        <tr className="h-14 border-b border-divider">
            <td className="pl-6">
                <Controller
                    control={control}
                    name={`lines.${index}.item`}
                    // 부품 오류는 서버 400만(요청할 수 없는 부품 · 같은 부품) — 칸은 빨간 테두리, 문구는 화면이 토스트로
                    render={({ field, fieldState }) => (
                        <ItemPicker
                            ref={field.ref}
                            value={field.value}
                            onChange={field.onChange}
                            pickedSkus={pickedSkus}
                            label={`${no}번째 줄 부품`}
                            invalid={fieldState.invalid}
                            // 열 폭을 채움(1440에서 약 320 — Figma 440에서 단가와 금액 열을 더하며 줄임, #64 A안). 고정 320이던 때는 좁은 창에서
                            // 열보다 넓어 옆 칸으로 넘칠 수 있었음(12/16). 긴 부품명은 끝이 말줄임, 펼친 목록에는 전체 이름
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
                    // 수량 오류는 빨간 테두리만(⑤) — 칸 아래 문구 자리가 없는 표 줄이라. 이유는 화면 읽기 프로그램만 읽음(aria-describedby)
                    render={({ field, fieldState }) => (
                        <>
                        <input
                            ref={field.ref}
                            name={field.name}
                            value={field.value}
                            onBlur={field.onBlur}
                            // 숫자만 남김(안전재고 수정 칸과 같은 방식). maxLength는 두지 않음: 브라우저가 숫자만 남기기 전 글자 수로 잘라
                            // 붙여 넣은 쉼표 숫자가 다른 수가 됨(PR #117). 상한(서버 Integer)은 스키마가 검사(#118)
                            onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ''))}
                            inputMode="numeric"
                            placeholder="수량"
                            aria-label={`${no}번째 줄 요청 수량`}
                            aria-invalid={fieldState.invalid || undefined}
                            aria-describedby={fieldState.error ? `${field.name}-error` : undefined}
                            className={`h-10 w-30 rounded-md border bg-white px-3.5 text-right text-body text-text outline-none placeholder:text-text-hint ${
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
            <td className={`text-right text-body ${!known ? 'text-text-hint' : low ? 'text-warning' : 'text-text'}`}>
                {known ? formatNumber(current) : '—'}
            </td>
            <td className={`text-right text-body ${known ? 'text-text' : 'text-text-hint'}`}>{known ? formatNumber(safety) : '—'}</td>
            <td className="pl-7 text-caption whitespace-nowrap text-text-hint">{recover && '안전재고 회복 권장'}</td>
            {/* 단가와 금액(#64) — SO-02 품목 표와 같은 모양(단가는 보통 글자, 금액은 굵게 ₩). 고른 순간의 단가라 예상 값이고,
                확정은 제출할 때 서버가 함(FR-SO-02). 수량이 빈칸이나 0이면 금액만 "—" */}
            <td className={`text-right text-body ${item ? 'text-text' : 'text-text-hint'}`}>{item ? formatNumber(item.unitPrice) : '—'}</td>
            {/* 아주 큰 금액이 삭제 버튼과 겹치지 않게 말줄임(화면 읽기 프로그램은 전체를 읽음) */}
            <td className="truncate pr-4 text-right">
                {amount === null ? (
                    <span className="text-body text-text-hint">—</span>
                ) : (
                    <span className="text-body-strong text-text">₩{formatNumber(amount)}</span>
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
