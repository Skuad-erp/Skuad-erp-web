// WH-01 창고 추가, 수정 양식. 칸 이름은 요청 필드 이름과 같게 둠(400 details 키를 칸에 그대로 붙이려고)
import { z } from 'zod'
import type { CreateWarehouseBody, UpdateWarehouseBody, WarehouseDetail, WarehouseType } from '@/shared/api'

export const WAREHOUSE_FORM_FIELDS = ['code', 'name', 'type', 'supplyWarehouseCode', 'address'] as const

export const WAREHOUSE_TYPE_LABEL: Record<WarehouseType, string> = { HQ: '본사', BRANCH: '지점' }

// 길이 제한(서버 칸 길이와 같음)
export const WAREHOUSE_CODE_MAX = 20
export const WAREHOUSE_NAME_MAX = 50
export const WAREHOUSE_ADDRESS_MAX = 200

// 입력 중에는 모두 문자열(null은 빈칸으로)
export type WarehouseForm = {
    code: string
    name: string
    type: WarehouseType | ''
    supplyWarehouseCode: string
    address: string
}

export const EMPTY_WAREHOUSE_FORM: WarehouseForm = { code: '', name: '', type: '', supplyWarehouseCode: '', address: '' }

// 수정 양식은 상세로 채움. 담당 창고는 요청 필드에 맞춰 코드만
export const warehouseFormOf = (warehouse: WarehouseDetail): WarehouseForm => ({
    code: warehouse.code,
    name: warehouse.name,
    type: warehouse.type,
    supplyWarehouseCode: warehouse.supplyWarehouse?.code ?? '',
    address: warehouse.address ?? '',
})

// 신규 코드: WH-HQ- 또는 WH-BR- 뒤에 숫자 3자리 이상(전체 20자까지), 접두어가 유형과 맞아야 함
const CODE_PREFIX: Record<WarehouseType, string> = { HQ: 'WH-HQ-', BRANCH: 'WH-BR-' }
const CODE_PATTERN = /^WH-(HQ|BR)-\d{3,14}$/
// 예시는 유형을 고르기 전엔 지점(창고 대부분이 지점), 고른 뒤엔 그 유형 접두어
export const codePlaceholderOf = (type: WarehouseType | '') => `예: ${CODE_PREFIX[type === '' ? 'BRANCH' : type]}000`
// 서버처럼 대문자로 바꿔 검사하고 보냄(wh-br-090도 받게)
const normalizeCode = (value: string) => value.trim().toUpperCase()

// 유형과 엮인 검사가 있어 superRefine으로 한꺼번에 함
// 수정은 코드 검사를 안 함: 저장된 옛 코드가 새 규칙에 안 맞아도 막지 않게
export function warehouseFormSchema(editing: boolean) {
    return z
        .object({
            code: z.string(),
            name: z.string(),
            type: z.enum(['HQ', 'BRANCH', '']),
            supplyWarehouseCode: z.string(),
            address: z.string(),
        })
        .superRefine((values, ctx) => {
            const issue = (path: keyof WarehouseForm, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
            const code = normalizeCode(values.code)
            if (!editing) {
                if (code === '') issue('code', '창고 코드를 입력해 주세요.')
                else if (code.length > WAREHOUSE_CODE_MAX) issue('code', `창고 코드는 ${WAREHOUSE_CODE_MAX}자 이하여야 합니다.`)
                else if (!CODE_PATTERN.test(code)) issue('code', '창고 코드는 WH-HQ- 또는 WH-BR- 뒤에 숫자 3자리 이상, 전체 20자 이하여야 합니다.')
                else if (values.type !== '' && !code.startsWith(CODE_PREFIX[values.type]))
                    issue('code', '창고 코드 접두어가 창고 유형과 맞지 않습니다.')
                if (values.type === '') issue('type', '창고 유형을 선택해 주세요.')
            }
            const name = values.name.trim()
            if (name === '') issue('name', '창고명을 입력해 주세요.')
            else if (name.length > WAREHOUSE_NAME_MAX) issue('name', `창고명은 ${WAREHOUSE_NAME_MAX}자 이하여야 합니다.`)
            if (values.type === 'BRANCH' && values.supplyWarehouseCode === '') issue('supplyWarehouseCode', '담당 본사 창고를 선택해 주세요.')
            if (values.address.trim().length > WAREHOUSE_ADDRESS_MAX) issue('address', `주소는 ${WAREHOUSE_ADDRESS_MAX}자 이하여야 합니다.`)
        })
}

const optional = (value: string) => (value.trim() === '' ? null : value.trim())

// 추가 본문. 담당 창고는 지점만 넣음(본사에 보내면 서버가 거절)
export function toCreateBody(values: WarehouseForm): CreateWarehouseBody {
    const type = values.type as WarehouseType // 스키마가 '' 를 막음
    return {
        code: normalizeCode(values.code),
        name: values.name.trim(),
        type,
        ...(type === 'BRANCH' ? { supplyWarehouseCode: values.supplyWarehouseCode } : {}),
        address: optional(values.address),
    }
}

// 수정은 연 순간의 상세와 비교해 바뀐 칸만 보냄(+ version). 주소를 지우면 빈 문자열: 서버가 null을 '그대로'로 읽어서
// 담당 창고도 바꿨을 때만: 보내면 서버가 늘 활성 여부를 검사해 담당 본사가 비활성이면 이름만 고쳐도 400이 됨
export function toUpdateBody(values: WarehouseForm, opened: WarehouseDetail): UpdateWarehouseBody {
    const before = warehouseFormOf(opened)
    const changed = (field: 'name' | 'address' | 'supplyWarehouseCode') => values[field].trim() !== before[field].trim()
    return {
        ...(changed('name') ? { name: values.name.trim() } : {}),
        ...(changed('address') ? { address: values.address.trim() } : {}),
        ...(values.type === 'BRANCH' && changed('supplyWarehouseCode') ? { supplyWarehouseCode: values.supplyWarehouseCode } : {}),
        version: opened.version,
    }
}
