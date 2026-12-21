import { http } from 'msw/http'
import type { CreatedVendor, VendorActivation, VendorDetail, VendorOption, VendorRow } from '@/shared/api'
import { env } from '@/shared/config'
import { HQ, HQ_MANAGERS, type Role } from '@/shared/lib'
import { currentUser, db, type MockVendor } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 공급사 목. 검사 순서, 오류 코드, 문구는 서버와 같게 둠
// 서버가 공백을 지우지 않고 길이, 형식 검사도 없어 목도 받은 그대로 저장
const VENDORS = `${env.apiBaseUrl}/api/vendors`
const PAGE_SIZES = ['10', '20', '50']

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'VENDOR_NOT_FOUND', '공급사를 찾을 수 없습니다.')
const duplicate = () => fail(409, 'VENDOR_CODE_DUPLICATE', '이미 등록된 공급사 코드입니다.')

// 로그인, PENDING, 역할 순으로 검사(서버 보안 필터와 같음)
function guard(request: Request, roles: readonly Role[]) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (!roles.includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') }
    return { user }
}

const toDetail = ({ vendorCode, name, contactPerson, phone, address, active }: MockVendor): VendorDetail => ({
    vendorCode,
    name,
    contactPerson,
    phone,
    address,
    active,
})
const findVendor = (code: string) => db.vendors.find((v) => v.vendorCode === code)

type VendorInput = Omit<MockVendor, 'active'>
const FIELDS = ['vendorCode', 'name', 'contactPerson', 'phone', 'address'] as const
const isBlank = (value: unknown) => typeof value !== 'string' || value.trim() === ''

// 등록, 수정 본문 검사. 모양이 틀리면 형식 오류, 아니면 칸마다 모아 VALIDATION_ERROR
// 코드는 서버처럼 VD- 뒤에 숫자 3자리 이상(12/20 Procurement #23)
async function readVendorBody(request: Request): Promise<{ input: VendorInput } | { error: Response }> {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return { error: formatError() }
    const record = body as Record<string, unknown>
    if (FIELDS.some((field) => record[field] != null && typeof record[field] !== 'string')) return { error: formatError() }
    const details: Record<string, string> = {}
    if (isBlank(record.vendorCode)) details.vendorCode = '공급사 코드를 입력해 주세요.'
    else if (typeof record.vendorCode === 'string' && !/^VD-\d{3,}$/.test(record.vendorCode)) {
        details.vendorCode = '공급사 코드는 VD- 뒤에 숫자 3자리 이상을 입력해 주세요. 예: VD-001'
    }
    if (isBlank(record.name)) details.name = '공급사 이름을 입력해 주세요.'
    if (Object.keys(details).length > 0) return { error: invalid(details) }
    const optional = (field: 'contactPerson' | 'phone' | 'address') => (record[field] as string | null | undefined) ?? null
    return {
        input: {
            vendorCode: record.vendorCode as string,
            name: record.name as string,
            contactPerson: optional('contactPerson'),
            phone: optional('phone'),
            address: optional('address'),
        },
    }
}

export const vendorsHandlers = [
    // 활성 공급사 선택지: 활성만, 페이지 없는 배열, 코드 순
    http.get(`${VENDORS}/active-options`, ({ request }) => {
        const { error } = guard(request, HQ)
        if (error) return error
        const options = db.vendors
            .filter((v) => v.active)
            .sort((a, b) => a.vendorCode.localeCompare(b.vendorCode))
            .map((v): VendorOption => ({ vendorCode: v.vendorCode, name: v.name }))
        return ok(options)
    }),

    // 목록: 비활성 포함, 코드 오름차순 고정
    http.get(VENDORS, ({ request }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const q = new URL(request.url).searchParams
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '페이지 번호는 1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '페이지 크기는 10, 20, 50 중 하나여야 합니다.'
        if (Object.keys(details).length > 0) return invalid(details)
        const rows = [...db.vendors]
            .sort((a, b) => a.vendorCode.localeCompare(b.vendorCode))
            .map(({ vendorCode, name, active, contactPerson, phone, address }): VendorRow => ({
                vendorCode,
                name,
                active,
                contactPerson,
                phone,
                address,
            }))
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),

    // 상세
    http.get(`${VENDORS}/:vendorCode`, ({ request, params }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const vendor = findVendor(String(params.vendorCode))
        return vendor ? ok(toDetail(vendor)) : notFound()
    }),

    // 등록: 늘 활성으로 시작
    http.post(VENDORS, async ({ request }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const read = await readVendorBody(request)
        if ('error' in read) return read.error
        const { input } = read
        if (findVendor(input.vendorCode)) return duplicate()
        db.vendors.push({ ...input, active: true })
        return ok<CreatedVendor>({ vendorCode: input.vendorCode, name: input.name, active: true }, 201)
    }),

    // 수정: 경로는 수정 전 코드, 본문은 전체 교체(빠진 선택 칸은 null)
    // 서버는 PO가 공급사를 id로 이어 새 코드로 보이는데, 목 PO는 코드를 들고 있어 같이 바꿈
    http.patch(`${VENDORS}/:vendorCode`, async ({ request, params }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const read = await readVendorBody(request)
        if ('error' in read) return read.error
        const { input } = read
        const vendor = findVendor(String(params.vendorCode))
        if (!vendor) return notFound()
        if (input.vendorCode !== vendor.vendorCode) {
            if (findVendor(input.vendorCode)) return duplicate()
            for (const order of db.purchaseOrders) if (order.vendorCode === vendor.vendorCode) order.vendorCode = input.vendorCode
        }
        Object.assign(vendor, input)
        return ok(toDetail(vendor))
    }),

    // 활성 변경: active는 뒤집기가 아니라 바꿀 값(이미 그 값이어도 성공)
    http.patch(`${VENDORS}/:vendorCode/activation`, async ({ request, params }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const body: unknown = await request.json().catch(() => undefined)
        if (typeof body !== 'object' || body === null || Array.isArray(body)) return formatError()
        const { active } = body as { active?: unknown }
        if (active == null) return invalid({ active: '활성 상태를 입력해 주세요.' })
        if (typeof active !== 'boolean') return formatError()
        const vendor = findVendor(String(params.vendorCode))
        if (!vendor) return notFound()
        vendor.active = active
        return ok<VendorActivation>({ vendorCode: vendor.vendorCode, active: vendor.active })
    }),
]
