// IM-02 부품 추가, 수정 양식. 칸 이름 = API 요청 필드 이름(서버 400 details 키를 그대로 칸에 붙임).
// 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버(Item main 0399572 ItemCreateRequest, ItemUpdateRequest 규칙을 옮김).
// 설계 docs/designs/im-items.md 2장 '추가와 수정 모달'
import { z } from 'zod'
import type { CreateItemBody, ItemDetail, ItemUnit, UpdateItemBody } from '@/shared/api'

export const ITEM_FORM_FIELDS = ['sku', 'name', 'category', 'unit', 'unitPrice', 'defaultSafetyStock', 'description'] as const

// 길이 제한(서버 요청 검사와 같음)
export const ITEM_SKU_MAX = 50
export const ITEM_NAME_MAX = 100
export const ITEM_CATEGORY_MAX = 50
export const ITEM_DESCRIPTION_MAX = 500
// 단가와 기본 안전재고는 서버가 int라 이 값을 넘으면 어느 칸인지 없는 400(REQUEST_INVALID_FORMAT)이 됨. 화면이 먼저 칸 아래에 알림
const INT_MAX = 2_147_483_647
export const ITEM_NUMBER_MAX_LENGTH = String(INT_MAX).length // 숫자 칸 글자 수(10자리)

// 입력 중에는 모두 문자열(단위는 고르기 전 '', 숫자 칸은 SO-05 수량 칸처럼 숫자만 남긴 글자, 설명의 null은 빈칸으로)
export type ItemForm = {
    sku: string
    name: string
    category: string
    unit: ItemUnit | ''
    unitPrice: string
    defaultSafetyStock: string
    description: string
}

export const EMPTY_ITEM_FORM: ItemForm = { sku: '', name: '', category: '', unit: '', unitPrice: '', defaultSafetyStock: '', description: '' }

// 수정: 모달을 열며 받은 상세로 채움
export const itemFormOf = (item: ItemDetail): ItemForm => ({
    sku: item.sku,
    name: item.name,
    category: item.category,
    unit: item.unit as ItemUnit, // 서버 enum 값(목록 줄 타입은 SO-05, PO-02 양식 때문에 글자로 둠, shared/api/items.ts)
    unitPrice: String(item.unitPrice),
    defaultSafetyStock: String(item.defaultSafetyStock),
    description: item.description ?? '',
})

// 서버와 같은 정리: SKU는 앞뒤 공백을 지우고 대문자로(대소문자만 다른 SKU도 서버는 같은 SKU로 봄)
export const normalizeSku = (value: string) => value.trim().toUpperCase()
const SKU_PATTERN = /^[A-Z0-9-]+$/

// 수정은 SKU와 단위가 읽기 전용이라 검사하지 않음(창고 코드와 같은 이유: 이미 저장된 값은 막지 않음)
export function itemFormSchema(editing: boolean) {
    return z
        .object({
            sku: z.string(),
            name: z.string(),
            category: z.string(),
            unit: z.enum(['EA', 'SET', 'L', 'BOX', '']),
            unitPrice: z.string(),
            defaultSafetyStock: z.string(),
            description: z.string(),
        })
        .superRefine((values, ctx) => {
            const issue = (path: keyof ItemForm, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
            if (!editing) {
                const sku = normalizeSku(values.sku)
                if (sku === '') issue('sku', 'SKU를 입력해 주세요.')
                else if (sku.length > ITEM_SKU_MAX || !SKU_PATTERN.test(sku))
                    issue('sku', `SKU는 영문 대문자, 숫자, 하이픈으로 1자부터 ${ITEM_SKU_MAX}자까지 입력해 주세요.`)
                if (values.unit === '') issue('unit', '단위를 선택해 주세요.')
            }
            const name = values.name.trim()
            if (name === '') issue('name', '부품명을 입력해 주세요.')
            else if (name.length > ITEM_NAME_MAX) issue('name', `부품명은 ${ITEM_NAME_MAX}자 이하여야 합니다.`)
            const category = values.category.trim()
            if (category === '') issue('category', '분류를 선택하거나 입력해 주세요.')
            else if (category.length > ITEM_CATEGORY_MAX) issue('category', `분류는 ${ITEM_CATEGORY_MAX}자 이하여야 합니다.`)
            // 숫자 칸은 숫자만 받으므로(칸에서 거름) 비었는지와 int 상한만 봄. 0은 허용(FR-IT-01 '0 이상')
            if (values.unitPrice === '') issue('unitPrice', '단가를 입력해 주세요.')
            else if (Number(values.unitPrice) > INT_MAX) issue('unitPrice', `단가는 ${INT_MAX.toLocaleString('ko-KR')}원 이하여야 합니다.`)
            if (values.defaultSafetyStock === '') issue('defaultSafetyStock', '기본 안전재고를 입력해 주세요.')
            else if (Number(values.defaultSafetyStock) > INT_MAX)
                issue('defaultSafetyStock', `기본 안전재고는 ${INT_MAX.toLocaleString('ko-KR')} 이하여야 합니다.`)
            if (values.description.trim().length > ITEM_DESCRIPTION_MAX) issue('description', `설명은 ${ITEM_DESCRIPTION_MAX}자 이하여야 합니다.`)
        })
}

// 보낼 본문: 앞뒤 공백을 지우고 SKU는 대문자로(서버도 같은 정리를 하지만 토스트, 중복 판단과 맞추려고 화면도 같게). 설명이 비면 null
export function toCreateBody(values: ItemForm): CreateItemBody {
    const description = values.description.trim()
    return {
        sku: normalizeSku(values.sku),
        name: values.name.trim(),
        category: values.category.trim(),
        unit: values.unit as ItemUnit, // 스키마가 '' 를 막음
        unitPrice: Number(values.unitPrice),
        defaultSafetyStock: Number(values.defaultSafetyStock),
        description: description === '' ? null : description,
    }
}

// 수정: 모달을 연 순간의 상세와 비교해 바뀐 칸만 보냄 + 그때의 version(창고 WH-01, 사용자 US-04와 같은 규칙). 서버는 빠진 칸을 그대로 둠.
// - 설명을 지우면 빈 문자열: 서버는 null을 '그대로'로 읽어 null로는 못 지움(빈 문자열이면 지움)
// - SKU와 단위는 보내지 않음(바꿀 수 없음, D-06). 그래서 IMMUTABLE_FIELD가 날 일이 없음
// 글자 칸은 앞뒤 공백을 지운 값으로, 숫자 칸은 숫자로 비교('007'과 7은 같은 값). 아무것도 안 바꿨으면 version만 가고 서버는 그대로 200
export function toUpdateBody(values: ItemForm, opened: ItemDetail): UpdateItemBody {
    const text = (field: 'name' | 'category' | 'description') => values[field].trim()
    const unitPrice = Number(values.unitPrice)
    const defaultSafetyStock = Number(values.defaultSafetyStock)
    return {
        ...(text('name') !== opened.name ? { name: text('name') } : {}),
        ...(text('category') !== opened.category ? { category: text('category') } : {}),
        ...(unitPrice !== opened.unitPrice ? { unitPrice } : {}),
        ...(defaultSafetyStock !== opened.defaultSafetyStock ? { defaultSafetyStock } : {}),
        ...(text('description') !== (opened.description ?? '').trim() ? { description: text('description') } : {}),
        version: opened.version,
    }
}
