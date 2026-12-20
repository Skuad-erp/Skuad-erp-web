// PO-05 공급사 추가, 수정 양식. 칸 이름은 요청 필드 이름과 같게 둠(400 details 키를 칸에 그대로 붙이려고)
import { z } from 'zod'
import type { VendorBody, VendorDetail } from '@/shared/api'

export const VENDOR_FORM_FIELDS = ['vendorCode', 'name', 'contactPerson', 'phone', 'address'] as const

// 입력 중에는 모두 문자열(선택 칸의 null은 빈칸으로)
export type VendorForm = Record<(typeof VENDOR_FORM_FIELDS)[number], string>

export const EMPTY_VENDOR_FORM: VendorForm = { vendorCode: '', name: '', contactPerson: '', phone: '', address: '' }

// 수정 양식은 상세로 채움
export const vendorFormOf = (vendor: VendorDetail): VendorForm => ({
    vendorCode: vendor.vendorCode,
    name: vendor.name,
    contactPerson: vendor.contactPerson ?? '',
    phone: vendor.phone ?? '',
    address: vendor.address ?? '',
})

// 공백뿐이면 빈칸으로 봄(보낼 때 앞뒤 공백을 지우므로)
const filled = (message: string) => z.string().refine((value) => value.trim() !== '', message)

// 서버와 같은 형식(VD- 뒤에 숫자 3자리 이상, 12/21 반영, Procurement #23). 서버는 대문자로 안 바꿔 화면도 그대로 봄
const VENDOR_CODE_PATTERN = /^VD-\d{3,}$/

export const vendorFormSchema = z.object({
    vendorCode: filled('공급사 코드를 입력해 주세요.').refine(
        (value) => value.trim() === '' || VENDOR_CODE_PATTERN.test(value.trim()),
        '공급사 코드는 VD- 뒤에 숫자 3자리 이상을 입력해 주세요. 예: VD-001',
    ),
    name: filled('공급사 이름을 입력해 주세요.'),
    contactPerson: z.string(),
    phone: z.string(),
    address: z.string(),
})

// 앞뒤 공백을 지워 보냄(서버는 안 지워 ' VD-007'이 다른 코드로 저장됨)
// 수정도 다섯 칸을 모두 보냄(전체 교체라 빼면 서버가 그 칸을 지움)
export function toVendorBody(values: VendorForm): VendorBody {
    const optional = (value: string) => (value.trim() === '' ? null : value.trim())
    return {
        vendorCode: values.vendorCode.trim(),
        name: values.name.trim(),
        contactPerson: optional(values.contactPerson),
        phone: optional(values.phone),
        address: optional(values.address),
    }
}
