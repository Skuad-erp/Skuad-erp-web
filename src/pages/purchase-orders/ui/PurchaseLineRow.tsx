// PO-02 주문 품목 한 줄: 부품, 단위, 주문 수량, 단가, 금액, 줄 삭제. SO-05 요청 품목 줄(RequestLineRow)과 같은 모양에서 지점 현재고,
// 안전재고, 안내 열을 뺌(구매는 공급사에서 본사 창고로 들어오는 주문이라 화면 명세 PO-02에 재고 열이 없음, 이슈 #85 12/12 결정 ⓑ).
// pages끼리 import할 수 없어 줄은 PO용으로 따로 두고, 금액 계산만 shared/lib를 같이 씀
import { Controller, useWatch, type Control } from 'react-hook-form'
import { IconX } from '@tabler/icons-react'
import { ItemPicker } from '@/features/item-picker'
import { formatNumber, lineAmount } from '@/shared/lib'
import { toPricedLine, withSavedPrice, type PurchaseOrderForm } from '../model/purchaseOrderForm'

type PurchaseLineRowProps = {
    index: number
    control: Control<PurchaseOrderForm>
    pickedSkus: readonly string[] // 모든 줄에서 고른 SKU: 부품 검색 상자가 다른 줄 것을 '담김'으로(같은 SKU 한 번, 화면 명세 PO-02)
    savedPrices?: ReadonlyMap<string, number> // 수정 모드: 주문에 저장된 단가(이미 담긴 부품을 다시 고르면 이 단가로)
    onRemove: () => void
}

export function PurchaseLineRow({ index, control, pickedSkus, savedPrices, onRemove }: PurchaseLineRowProps) {
    const item = useWatch({ control, name: `lines.${index}.item` })
    const orderedQuantity = useWatch({ control, name: `lines.${index}.orderedQuantity` })
    const amount = lineAmount(toPricedLine({ item, orderedQuantity }))
    const no = index + 1

    return (
        <tr className="h-14 border-b border-divider">
            <td className="pl-6">
                <Controller
                    control={control}
                    name={`lines.${index}.item`}
                    // 부품 오류는 서버 400만(없는 부품, 비활성 부품, 같은 부품): 칸은 빨간 테두리, 문구는 화면이 토스트로(SO-05와 같음)
                    render={({ field, fieldState }) => (
                        <ItemPicker
                            ref={field.ref}
                            value={field.value}
                            onChange={(picked) => field.onChange(withSavedPrice(picked, savedPrices))}
                            pickedSkus={pickedSkus}
                            label={`${no}번째 줄 부품`}
                            invalid={fieldState.invalid}
                            // Figma SO-05 품목 줄 검색칸 440(재고 열이 없어 SO-05처럼 줄이지 않음). 열이 그보다 좁으면 열 폭까지만 —
                            // 고정 440이던 때 1280 이하에서 단위 칸 위로 넘침(12/16)
                            className="w-full max-w-110"
                        />
                    )}
                />
            </td>
            <td className="pl-6">
                {/* 단위는 고른 부품의 단위(바꿀 수 없음) */}
                <span className="flex h-6 w-14 items-center justify-center rounded bg-surface-subtle text-caption text-text-secondary">
                    {item?.unit ?? '—'}
                </span>
            </td>
            <td className="pl-6">
                <Controller
                    control={control}
                    name={`lines.${index}.orderedQuantity`}
                    // 수량 오류는 빨간 테두리만: 칸 아래 문구 자리가 없는 표 줄이라. 이유는 화면 읽기 프로그램만 읽음(SO-05와 같음)
                    render={({ field, fieldState }) => (
                        <>
                            <input
                                ref={field.ref}
                                name={field.name}
                                value={field.value}
                                onBlur={field.onBlur}
                                // 숫자만 남김. maxLength는 두지 않음: 숫자만 남기기 전 글자 수로 잘라 붙여 넣은 쉼표 숫자가 다른 수가 됨(PR #117).
                                // 상한(서버 Integer)은 스키마가 검사(#118)
                                onChange={(e) => field.onChange(e.target.value.replace(/\D/g, ''))}
                                inputMode="numeric"
                                placeholder="수량"
                                aria-label={`${no}번째 줄 주문 수량`}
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
            {/* 단가: 고른 부품의 단가(고칠 수 없음, 화면 명세 PO-02). 새로 담는 부품은 저장할 때 서버가 그때 부품 단가로 정하고,
                이미 담긴 부품은 저장된 단가 그대로(FR-PO-07) */}
            <td className={`text-right text-body ${item ? 'text-text' : 'text-text-hint'}`}>{item ? formatNumber(item.unitPrice) : '—'}</td>
            {/* 아주 큰 금액이 삭제 버튼과 겹치지 않게 말줄임(화면 읽기 프로그램은 전체를 읽음). 수량이 빈칸이나 0이면 "—" */}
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
