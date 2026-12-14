import { http } from 'msw/http'
import type { CreatedVendor, VendorActivation, VendorDetail, VendorOption, VendorRow } from '@/shared/api'
import { env } from '@/shared/config'
import { HQ, HQ_MANAGERS, type Role } from '@/shared/lib'
import { currentUser, db, type MockVendor } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 공급사(Procurement). 순서, 코드, 문구는 서버(VendorController, VendorService, 공급사 DTO, SecurityConfiguration, cc5e74a)와 같게.
// 권한: 활성 선택지는 본사 세 역할, 나머지는 ADMIN, HQ_MANAGER. 서버는 공백을 지우지 않고 길이, 형식 검사도 없어 목도 받은 그대로 저장
const VENDORS = `${env.apiBaseUrl}/api/vendors`
const PAGE_SIZES = ['10', '20', '50']

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'VENDOR_NOT_FOUND', '공급사를 찾을 수 없습니다.')
const duplicate = () => fail(409, 'VENDOR_CODE_DUPLICATE', '이미 등록된 공급사 코드입니다.')

// 로그인, 비밀번호 변경 전(PENDING), 역할 순(서버 보안 필터). 역할 403 문구는 서버 그대로
function guard(request: Request, roles: readonly Role[]) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (!roles.includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '이 기능을 사용할 권한이 없습니다.') }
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

// 등록, 수정 본문(Bean Validation): JSON 객체가 아니거나 문자열이 아닌 값이면 400 REQUEST_INVALID_FORMAT(칸 없음),
// 아니면 칸마다 모아 400 VALIDATION_ERROR. 코드 'active-options'는 활성 선택지 주소와 겹쳐 서버가 막음
async function readVendorBody(request: Request): Promise<{ input: VendorInput } | { error: Response }> {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return { error: formatError() }
    const record = body as Record<string, unknown>
    if (FIELDS.some((field) => record[field] != null && typeof record[field] !== 'string')) return { error: formatError() }
    const details: Record<string, string> = {}
    if (isBlank(record.vendorCode)) details.vendorCode = '공급사 코드를 입력해 주세요.'
    else if (record.vendorCode === 'active-options') details.vendorCode = '사용할 수 없는 공급사 코드입니다.'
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
    // 활성 공급사 선택지(VD-06): 본사 세 역할, 활성만, 페이지 없는 배열, 코드 순(서버 findAllByActiveTrueOrderByVendorCodeAsc)
    http.get(`${VENDORS}/active-options`, ({ request }) => {
        const { error } = guard(request, HQ)
        if (error) return error
        const options = db.vendors
            .filter((v) => v.active)
            .sort((a, b) => a.vendorCode.localeCompare(b.vendorCode))
            .map((v): VendorOption => ({ vendorCode: v.vendorCode, name: v.name }))
        return ok(options)
    }),

    // 목록(VD-02): 비활성 포함, 코드 오름차순 고정. page 1 이상(기본 1), size 10, 20, 50(기본 20)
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
            .map(({ vendorCode, name, active }): VendorRow => ({ vendorCode, name, active }))
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),

    // 상세(VD-03)
    http.get(`${VENDORS}/:vendorCode`, ({ request, params }) => {
        const { error } = guard(request, HQ_MANAGERS)
        if (error) return error
        const vendor = findVendor(String(params.vendorCode))
        return vendor ? ok(toDetail(vendor)) : notFound()
    }),

    // 등록(VD-01): 본문 검사 → 코드 중복 409 → 저장(늘 활성으로 시작). 201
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

    // 수정(VD-04): 경로는 수정 전 코드, 본문은 다섯 칸 전체 교체(빠진 선택 칸은 null). 본문 검사 → 없으면 404 → 코드를 바꿨는데
    // 다른 공급사가 쓰면 409 → 저장. 서버는 구매 주문이 공급사를 id로 이어 코드를 바꾸면 기존 PO도 새 코드로 보이는데, 목 PO는
    // 코드를 들고 있어 같이 바꿈(이름은 주문 때 값 그대로)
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

    // 활성 변경(VD-05): 본문 { active }는 바꿀 값. 비면 400, 불리언이 아니면 형식 오류 → 없으면 404 → 저장(이미 그 값이어도 성공)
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
