// WH-01 창고 추가, 수정 양식. 칸 이름 = API 요청 필드 이름(서버 400 details 키를 그대로 칸에 붙임).
// 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버(FR-WH-01, 03 규칙을 그대로 옮김). 서버 문구는 공유 전이라 문구는 목과 같게(가정)
import { z } from 'zod'
import type { CreateWarehouseBody, UpdateWarehouseBody, WarehouseDetail, WarehouseType } from '@/shared/api'

export const WAREHOUSE_FORM_FIELDS = ['code', 'name', 'type', 'supplyWarehouseCode', 'address'] as const

export const WAREHOUSE_TYPE_LABEL: Record<WarehouseType, string> = { HQ: '본사', BRANCH: '지점' }

// 길이 제한(FR-WH-01, 03, 엔티티 Warehouse 칸 길이와 같음)
export const WAREHOUSE_CODE_MAX = 20
export const WAREHOUSE_NAME_MAX = 50
export const WAREHOUSE_ADDRESS_MAX = 200

// 입력 중에는 모두 문자열(유형은 고르기 전 '', 담당 창고와 주소의 null은 빈칸으로)
export type WarehouseForm = {
    code: string
    name: string
    type: WarehouseType | ''
    supplyWarehouseCode: string
    address: string
}

export const EMPTY_WAREHOUSE_FORM: WarehouseForm = { code: '', name: '', type: '', supplyWarehouseCode: '', address: '' }

// 수정: 모달을 열며 받은 상세로 채움. 담당 창고는 응답에선 { code, name }이지만 양식 칸은 요청 필드(supplyWarehouseCode)라 코드만
export const warehouseFormOf = (warehouse: WarehouseDetail): WarehouseForm => ({
    code: warehouse.code,
    name: warehouse.name,
    type: warehouse.type,
    supplyWarehouseCode: warehouse.supplyWarehouse?.code ?? '',
    address: warehouse.address ?? '',
})

// 신규 코드: 'WH-HQ-' 또는 'WH-BR-' + 숫자 3자리 이상, 접두어가 유형과 맞아야 함(FR-WH-01. 예 WH-BR-1000)
const CODE_PREFIX: Record<WarehouseType, string> = { HQ: 'WH-HQ-', BRANCH: 'WH-BR-' }
const CODE_PATTERN = /^WH-(HQ|BR)-\d{3,}$/
export const codePlaceholderOf = (type: WarehouseType | '') => (type === '' ? 'WH-HQ-000 또는 WH-BR-000' : `${CODE_PREFIX[type]}000`)

// 유형과 엮인 검사(코드 접두어, 담당 창고)는 칸 하나짜리 규칙으로 못 써서 superRefine으로 한꺼번에.
// 수정은 코드와 유형이 읽기 전용이라 코드 검사를 하지 않음(이미 저장된 옛 코드가 새 규칙에 안 맞아도 막지 않게, FR-WH-01 '기존 코드 보존')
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
            const code = values.code.trim()
            if (!editing) {
                if (code === '') issue('code', '창고 코드를 입력해 주세요.')
                else if (code.length > WAREHOUSE_CODE_MAX) issue('code', `창고 코드는 ${WAREHOUSE_CODE_MAX}자 이하여야 합니다.`)
                else if (!CODE_PATTERN.test(code)) issue('code', '창고 코드는 WH-HQ- 또는 WH-BR- 뒤에 숫자 3자리 이상이어야 합니다.')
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

// 보낼 본문: 앞뒤 공백을 지우고 주소가 비면 null. 담당 창고는 지점만 넣음(본사에 담당 창고를 보내면 서버가 거절, FR-WH-01)
export function toCreateBody(values: WarehouseForm): CreateWarehouseBody {
    const type = values.type as WarehouseType // 스키마가 '' 를 막음
    return {
        code: values.code.trim(),
        name: values.name.trim(),
        type,
        ...(type === 'BRANCH' ? { supplyWarehouseCode: values.supplyWarehouseCode } : {}),
        address: optional(values.address),
    }
}

// 수정: 모달을 연 순간의 상세와 비교해 바뀐 칸만 보냄 + 그때의 version(FR-WH-03). 서버는 빠진 칸을 그대로 둠.
// - 주소를 지우면 빈 문자열: 서버는 null을 '그대로'로 읽어 null로는 못 지움(빈 문자열이면 지움, 12/16 Inventory 코드 확인)
// - 담당 창고는 바꿨을 때만: 보내면 서버가 같은 값이어도 활성 본사 창고인지 늘 검사해서, 담당 본사가 비활성인 비활성 지점은
//   이름만 고쳐도 400이 됨
// 비교는 앞뒤 공백을 지운 값으로(공백만 바꾼 것은 안 바뀐 것). 아무것도 안 바꿨으면 version만 가고 서버는 바꾸지 않고 200.
// 다른 안: 늘 다 보내고 주소만 빈 문자열로 — 담당 창고 문제가 남음. 사용자 수정(US-04)도 바뀐 칸만 보내는 같은 규칙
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
