// PO-02 구매 등록과 수정 양식 값. 칸 이름 = API 요청 필드 이름(vendorCode, targetWarehouseCode, expectedArrivalDate, note, lines[].orderedQuantity)이라
// 서버 400 details 키를 칸에 붙일 수 있음(SO-05 requestForm과 같은 방식). 줄에는 고른 부품 전체(이름, 단위, 단가는 화면 표시용)를 두고,
// 보낼 때 { sku, orderedQuantity }만 꺼냄. 수정 모드는 저장된 주문으로 채우고 같은 검증을 씀(화면 명세 PO-02)
import { z } from 'zod'
import type { PickedItem } from '@/features/item-picker'
import type { CreatePurchaseOrderBody, PurchaseOrderDetail, UpdatePurchaseOrderBody, WarehouseOption } from '@/shared/api'
import { INT_MAX, oneYearLater, seoulToday, type PricedLine } from '@/shared/lib'

export const MAX_LINES = 100 // 한 주문 최대 100줄(화면 명세 PO-02, 서버도 100줄 넘으면 400)
export const NOTE_MAX = 500 // 메모 최대 500자(화면 명세 PO-02)
// 납품 창고 선택지: 창고 선택지(활성) 중 본사 창고만(화면 명세 PO-02 '활성 중 WH-HQ-만'). 서버도 활성 본사가 아니면 400.
// 본사인지는 선택 목록이 주는 유형으로 봄(12/15 공유)
export const hqWarehouses = (options: readonly WarehouseOption[]) => options.filter((w) => w.type === 'HQ')

// 수량은 칸에 친 글자 그대로(숫자만 남김): 빈칸을 0과 구분해야 해서 숫자로 바꾸는 건 보낼 때(SO-05와 같음)
export type PurchaseLine = { item: PickedItem | null; orderedQuantity: string }

export type PurchaseOrderForm = {
    vendorCode: string // 고르기 전 ''
    targetWarehouseCode: string // 고르기 전 ''
    expectedArrivalDate: string // yyyy-MM-dd. 비우면 ''이고 보낼 때 null(임시저장은 비워도 됨, 확정할 때 필수)
    note: string
    lines: PurchaseLine[]
}

// 줄과 처음 값은 함수로: 같은 객체를 여러 줄이 나눠 쓰지 않게
export const emptyLine = (): PurchaseLine => ({ item: null, orderedQuantity: '' })
export const purchaseOrderFormDefaults = (): PurchaseOrderForm => ({
    vendorCode: '',
    targetWarehouseCode: '',
    expectedArrivalDate: '',
    note: '',
    lines: [emptyLine()],
})

// 수정 모드: 저장된 주문으로 양식을 채움. 줄 단가는 주문에 저장된 단가(담을 때 값, FR-PO-07, AC-06). 비운 예정일과 메모는 빈칸,
// 품목이 0줄이면 빈 줄 하나(등록과 같은 모습)
export function formValuesOf(order: PurchaseOrderDetail): PurchaseOrderForm {
    return {
        vendorCode: order.vendorCode,
        targetWarehouseCode: order.targetWarehouseCode,
        expectedArrivalDate: order.expectedArrivalDate ?? '',
        note: order.note ?? '',
        lines: order.lines.length
            ? order.lines.map((line) => ({
                  item: { sku: line.sku, name: line.itemName, unit: line.unit, unitPrice: line.unitPrice },
                  orderedQuantity: String(line.orderedQuantity),
              }))
            : [emptyLine()],
    }
}

// 저장된 단가(SKU → 단가). 이미 담긴 부품을 지웠다가 다른 줄에 다시 담아도 서버는 저장 단가를 씀(저장할 때 그 SKU가 아직 주문에 있어서,
// 883a71c). 부품 검색 상자는 지금 단가를 주므로, 그 SKU면 저장 단가로 바꿔 넣어 화면 금액이 서버와 같게
export const savedPricesOf = (order: PurchaseOrderDetail): ReadonlyMap<string, number> => new Map(order.lines.map((line) => [line.sku, line.unitPrice]))

export function withSavedPrice(item: PickedItem, savedPrices: ReadonlyMap<string, number> | undefined): PickedItem {
    const saved = savedPrices?.get(item.sku)
    return saved === undefined ? item : { ...item, unitPrice: saved }
}

// 줄 금액과 예상 총금액에 넣을 꼴: 부품을 고르고 수량이 1 이상인 줄만(SO-05와 같은 기준), 단가는 고른 부품의 단가
export const toPricedLine = ({ item, orderedQuantity }: PurchaseLine): PricedLine =>
    item !== null && Number(orderedQuantity) > 0 ? { unitPrice: item.unitPrice, quantity: Number(orderedQuantity) } : null

// ── 화면 검증(초안 기준, 설계 4-2): 빨리 알려 주려는 것이고 최종 판단은 서버. 칸 문구는 명세에 없어 정함 ──

const QUANTITY_INVALID = '주문 수량을 1 이상 입력해 주세요.' // 칸 아래 문구 자리가 없어 빨간 테두리만, 화면 읽기 프로그램만 읽음
const QUANTITY_TOO_LARGE = `주문 수량은 ${INT_MAX.toLocaleString('ko-KR')} 이하로 입력해 주세요.` // 서버 Integer 상한(#118)

// 부품을 고른 줄만 보냄. 부품을 안 고른 빈 줄은 빼고, 수량만 친 줄도 부품이 없으면 뺌(SO-05와 같음)
const isPicked = (line: PurchaseLine): line is PurchaseLine & { item: PickedItem } => line.item !== null
const isQuantity = (value: string) => /^\d+$/.test(value) && Number(value) > 0 // 숫자만 받는 칸이라 숫자 글자만 옴
const isTooLarge = (value: string) => Number(value) > INT_MAX // 아주 긴 숫자는 Infinity라 역시 초과

export const purchaseOrderFormSchema = z.object({
    vendorCode: z.string().min(1, '공급사를 선택해 주세요.'),
    targetWarehouseCode: z.string().min(1, '납품 창고를 선택해 주세요.'),
    // 비우면 통과(임시저장). 넣었으면 검사하는 순간의 서울 오늘부터 1년 뒤 같은 날까지(서버 plusYears(1)과 같은 끝, FR-PO-06)
    expectedArrivalDate: z
        .string()
        .refine((v) => v === '' || (v >= seoulToday() && v <= oneYearLater(seoulToday())), '도착 예정일은 오늘부터 1년 뒤까지 고를 수 있습니다.'),
    note: z.string().max(NOTE_MAX, `메모는 ${NOTE_MAX}자까지 쓸 수 있습니다.`),
    // 임시저장은 품목 0줄도 됨(확정할 때 1줄 이상, 화면 명세 PO-02 '라인 0개: 확정 차단'). 고른 줄만 수량을 봄
    lines: z
        .array(
            z.object({
                item: z.object({ sku: z.string(), name: z.string(), unit: z.string(), unitPrice: z.number() }).nullable(),
                orderedQuantity: z.string(),
            }),
        )
        .superRefine((lines, ctx) => {
            lines.forEach((line, i) => {
                if (!isPicked(line)) return
                if (!isQuantity(line.orderedQuantity)) ctx.addIssue({ code: 'custom', message: QUANTITY_INVALID, path: [i, 'orderedQuantity'] })
                else if (isTooLarge(line.orderedQuantity))
                    ctx.addIssue({ code: 'custom', message: QUANTITY_TOO_LARGE, path: [i, 'orderedQuantity'] })
            })
        }),
}) satisfies z.ZodType<PurchaseOrderForm>

// 화면 검증 실패 때 상한을 넘은 첫 줄의 토스트 문구(없으면 null). 빨간 테두리만으로는 넘친 이유가 안 보여서(SO-05와 같음, #118)
export function tooLargeQuantityMessage(lines: readonly PurchaseLine[]): string | null {
    const index = lines.findIndex((line) => isPicked(line) && isQuantity(line.orderedQuantity) && isTooLarge(line.orderedQuantity))
    return index < 0 ? null : `${index + 1}번째 줄: ${QUANTITY_TOO_LARGE}`
}

// 보낼 본문 + '보낸 줄 번호 → 화면 줄 번호' 표: 빈 줄을 빼고 보내서 서버 오류의 줄 번호(lines[2])가 화면 줄과 다름(SO-05와 같음).
// 등록(POST) 본문이고, 수정(PATCH)도 같은 칸에 version을 더해 씀(#85 ③)
export function toDraftBody(values: PurchaseOrderForm): { body: CreatePurchaseOrderBody; formIndexes: number[] } {
    const formIndexes: number[] = []
    const lines: CreatePurchaseOrderBody['lines'] = []
    values.lines.forEach((line, i) => {
        if (!isPicked(line)) return
        formIndexes.push(i)
        lines.push({ sku: line.item.sku, orderedQuantity: Number(line.orderedQuantity) })
    })
    return {
        body: {
            vendorCode: values.vendorCode,
            targetWarehouseCode: values.targetWarehouseCode,
            expectedArrivalDate: values.expectedArrivalDate === '' ? null : values.expectedArrivalDate,
            note: values.note.trim() === '' ? null : values.note, // 비우거나 공백뿐이면 메모 없음(SO-05와 같음)
            lines,
        },
        formIndexes,
    }
}

// 수정 본문: 화면에서 연 주문의 version + 머리 칸과 품목 전체를 늘 보냄. 안 보내면 그대로인 서버 규칙(883a71c)이지만, 같은 품목 목록을
// 다시 보내도 결과가 같아서(이미 담긴 SKU는 저장 단가와 줄 번호 그대로, 수량만) 늘 보내는 쪽이 단순함. 설계 5장 ⑪의 '품목을 건드렸을 때만'은
// 이 답을 모를 때의 안이라 그 조건('늘 보내도 같으면 늘 보냄')대로 줄임
export function toUpdateBody(values: PurchaseOrderForm, version: number): { body: UpdatePurchaseOrderBody; formIndexes: number[] } {
    const { body, formIndexes } = toDraftBody(values)
    return { body: { version, ...body }, formIndexes }
}

// ── 확정 조건(설계 5장 ⑩): 스키마는 초안 기준 하나이고, [확정]일 때만 이 둘을 더 봄(화면 명세 PO-02 '라인 0개, 예정일 없음: 확정 차단',
// FR-PO-08). 문구는 명세에 없어 정함 ──

export const CONFIRM_LINES_REQUIRED = '확정하려면 품목을 1개 이상 담아 주세요.'

export function confirmProblems(values: PurchaseOrderForm): { expectedArrivalDate?: string; lines?: string } {
    return {
        expectedArrivalDate: values.expectedArrivalDate === '' ? '확정하려면 도착 예정일을 선택해 주세요.' : undefined,
        lines: values.lines.some(isPicked) ? undefined : CONFIRM_LINES_REQUIRED,
    }
}

// 수정 모드에서 저장된 공급사나 창고가 선택지(활성만)에 없으면 그사이 비활성이 된 것: 그 값을 '(비활성)' 줄로 더해 무엇이 저장돼
// 있었는지 보이게 하고, 화면은 칸 아래에 다른 값을 고르라고 알림(설계 5장 ⑧). 그대로 저장하면 서버 400 문구가 같은 칸 아래에 옴.
// 선택지를 받기 전이나 실패면 판단하지 않음
export type Option = { value: string; label: string }

export function withSavedOption(options: readonly Option[] | undefined, saved: Option | null): { options: readonly Option[] | undefined; inactive: string | null } {
    if (!options || !saved || options.some((option) => option.value === saved.value)) return { options, inactive: null }
    return { options: [...options, { value: saved.value, label: `${saved.label} (비활성)` }], inactive: saved.value }
}

// 서버 400 details 키 → 화면 칸 이름. 줄 키(lines[2].sku)의 번호는 보낸 순서라 화면 줄로 되돌리고, 부품 오류(sku)는 부품 칸(item)에.
// 키 모양은 Procurement main 코드에서 확인(lines[i].sku, lines[i].orderedQuantity). 모르는 키는 null(붙일 칸이 없음 → 화면이 토스트)
export type PurchaseOrderFieldName =
    | 'vendorCode'
    | 'targetWarehouseCode'
    | 'expectedArrivalDate'
    | 'note'
    | 'lines'
    | `lines.${number}.item`
    | `lines.${number}.orderedQuantity`

export function toFieldName(key: string, formIndexes: readonly number[]): PurchaseOrderFieldName | null {
    if (key === 'vendorCode' || key === 'targetWarehouseCode' || key === 'expectedArrivalDate' || key === 'note' || key === 'lines') return key
    const match = /^lines\[(\d+)\]\.(sku|orderedQuantity)$/.exec(key)
    const index = match ? formIndexes[Number(match[1])] : undefined
    if (!match || index === undefined) return null
    return match[2] === 'sku' ? `lines.${index}.item` : `lines.${index}.orderedQuantity`
}
