// 부품 목. 규칙, 순서, 문구는 서버와 같게 둠(SKU 형식 문구의 가운뎃점만 쉼표로 바꿈)
import { http } from 'msw/http'
import { ITEM_SORT_FIELDS, ITEM_UNITS, type ActiveItemCount, type ItemDetail, type ItemRow, type ItemSortField, type ItemUnit } from '@/shared/api'
import { env } from '@/shared/config'
import { HQ, type Role } from '@/shared/lib'
import { currentUser, db, seoulOffsetDateTime, type MockItem } from '../db'
import { fail, ok, unauthorized } from '../respond'

const ITEMS = `${env.apiBaseUrl}/api/items`
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기
const STATUSES = ['ACTIVE', 'INACTIVE', 'ALL']
const SKU_PATTERN = /^[A-Z0-9-]{1,50}$/ // 공백 제거, 대문자로 바꾼 뒤 검사
const RESERVED_SKUS = ['CATEGORIES', 'ACTIVE-COUNT'] // 같은 자리의 고정 주소와 겹쳐 SKU로 못 씀
const INT_MAX = 2_147_483_647 // 서버 칸이 int라 넘으면 형식 오류

const REQUIRED = '필수 값입니다.'
const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'ITEM_NOT_FOUND', '부품을 찾을 수 없습니다.')

// 로그인, PENDING, 역할 순으로 요청 검사보다 먼저 봄. roles가 없으면 전원
function guard(request: Request, roles?: readonly Role[]) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (roles && !roles.includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') }
    return { user }
}

// 경로의 SKU도 등록 때처럼 공백을 지우고 대문자로 바꿔 찾음
const normalizeSku = (raw: string) => raw.trim().toUpperCase()
const findItem = (rawSku: string) => db.items.find((i) => i.sku === normalizeSku(rawSku))

function toRow(item: MockItem): ItemRow {
    return {
        sku: item.sku,
        name: item.name,
        category: item.category,
        unit: item.unit,
        unitPrice: item.unitPrice,
        defaultSafetyStock: item.safetyStock,
        active: item.active,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
    }
}
const toDetail = (item: MockItem): ItemDetail => ({ ...toRow(item), description: item.description, version: item.version })

// 코드 순서 비교(서버 DB 정렬 규칙과 같음, 한글은 가나다)
const byCode = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0)

// 단위는 DB enum 순서, 상태는 비활성 → 활성. 시각은 같은 꼴 글자라 글자 순서가 시간 순서
function compare(a: MockItem, b: MockItem, field: ItemSortField) {
    if (field === 'unit') return ITEM_UNITS.indexOf(a.unit) - ITEM_UNITS.indexOf(b.unit)
    if (field === 'defaultSafetyStock') return a.safetyStock - b.safetyStock
    if (field === 'active') return Number(a.active) - Number(b.active)
    return byCode(a[field], b[field]) // name, sku, category, createdAt, updatedAt
}

// ── 등록, 수정 본문 ──
// 글자 칸에 글자가 아닌 값, 숫자 칸에 정수가 아니거나 int를 넘는 값이 오면 null(형식 오류)
async function readBody(request: Request, textFields: readonly string[], intFields: readonly string[]) {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    const badText = textFields.some((f) => record[f] != null && typeof record[f] !== 'string')
    const badInt = intFields.some((f) => record[f] != null && (!Number.isInteger(record[f]) || Math.abs(record[f] as number) > INT_MAX))
    return badText || badInt ? null : record
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : null)

// 칸 검사(앞뒤 공백을 지운 값으로). 등록은 빠지면 필수 오류, 수정은 보낸 칸만 봄
function fieldProblems(record: Record<string, unknown>, editing: boolean) {
    const details: Record<string, string> = {}
    const checkText = (field: 'name' | 'category', max: number) => {
        const value = text(record[field])
        if (editing && value === null) return // 안 보냄 = 그대로
        if (!value) details[field] = editing ? '빈 값으로 바꿀 수 없습니다.' : REQUIRED
        else if (value.length > max) details[field] = `${max}자 이하로 입력해 주세요.`
    }
    checkText('name', 100)
    checkText('category', 50)
    for (const field of ['unitPrice', 'defaultSafetyStock'] as const) {
        const value = record[field] as number | null | undefined
        if (value == null) {
            if (!editing) details[field] = REQUIRED
        } else if (value < 0) details[field] = '0 이상이어야 합니다.'
    }
    // 설명 길이: 등록은 공백을 지운 값, 수정은 받은 그대로(서버와 같음)
    const description = typeof record.description === 'string' ? (editing ? record.description : record.description.trim()) : ''
    if (description.length > 500) details.description = '500자 이하로 입력해 주세요.'
    return details
}

export const itemsHandlers = [
    // 활성 부품 수(대시보드 '총 SKU'). :sku보다 앞에 둬야 'active-count'가 SKU로 잡히지 않음
    http.get(`${ITEMS}/active-count`, ({ request }) => {
        const { user, error } = guard(request, HQ)
        if (!user) return error
        return ok({ count: db.items.filter((i) => i.active).length } satisfies ActiveItemCount)
    }),

    // 분류 목록: 비활성 부품 포함, 중복 없이 가나다 순. 이것도 :sku보다 앞에 둠
    http.get(`${ITEMS}/categories`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const items = [...new Set(db.items.map((i) => i.category))].sort(byCode)
        return ok({ items, totalCount: items.length })
    }),

    // 부품 목록. 빈 파라미터는 기본값으로 봄(서버와 같음)
    http.get(ITEMS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const value = (name: string, fallback: string) => q.get(name)?.trim() || fallback
        const keyword = value('keyword', '')
        const category = value('category', '')
        const status = value('status', 'ACTIVE')
        const sort = value('sort', 'name')
        const direction = value('direction', 'asc')
        const page = Number(value('page', '1'))
        const size = value('size', '20')

        // 잘못된 값은 400. 화면은 정해진 값만 보내 보통은 오지 않음
        const details: Record<string, string> = {}
        if (keyword.length > 100) details.keyword = '100자 이하로 입력해 주세요.'
        if (category.length > 50) details.category = '50자 이하로 입력해 주세요.'
        if (!STATUSES.includes(status)) details.status = 'ACTIVE, INACTIVE, ALL 중 하나여야 합니다.'
        if (!(ITEM_SORT_FIELDS as readonly string[]).includes(sort)) details.sort = `${ITEM_SORT_FIELDS.join(', ')} 중 하나여야 합니다.`
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc, desc 중 하나여야 합니다.'
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        else if (page > 100_000) details.page = '100000 이하여야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (Object.keys(details).length > 0) return invalid(details)

        const needle = keyword.toLowerCase()
        const sortField = sort as ItemSortField
        const sign = direction === 'desc' ? -1 : 1
        const filtered = db.items
            .filter(
                (i) =>
                    (!needle || i.name.toLowerCase().includes(needle) || i.sku.toLowerCase().includes(needle)) &&
                    (!category || i.category === category) &&
                    (status === 'ALL' || i.active === (status === 'ACTIVE')),
            )
            // 값이 같으면 방향과 상관없이 SKU 오름차순. 페이지를 넘겨도 순서가 섞이지 않게
            .sort((a, b) => sign * compare(a, b, sortField) || compare(a, b, 'sku'))

        const pageSize = Number(size)
        return ok({
            items: filtered.slice((page - 1) * pageSize, page * pageSize).map(toRow),
            totalCount: filtered.length,
            totalPages: Math.ceil(filtered.length / pageSize),
        })
    }),

    // 부품 상세. 비활성 부품도 조회됨
    http.get(`${ITEMS}/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const item = findItem(String(params.sku))
        return item ? ok(toDetail(item)) : notFound()
    }),

    // 부품 등록. 순서: 형식 → 칸 → 예약어 → SKU 중복(서버와 같음)
    http.post(ITEMS, async ({ request }) => {
        const { user, error } = guard(request, HQ)
        if (!user) return error
        const record = await readBody(request, ['sku', 'name', 'category', 'unit', 'description'], ['unitPrice', 'defaultSafetyStock'])
        if (!record) return formatError()
        const details = fieldProblems(record, false)
        const sku = text(record.sku)?.toUpperCase() ?? ''
        if (!sku) details.sku = REQUIRED
        else if (!SKU_PATTERN.test(sku)) details.sku = '영문 대문자, 숫자, 하이픈으로 1자부터 50자까지 입력해 주세요.'
        const unit = text(record.unit) ?? ''
        if (!unit) details.unit = REQUIRED
        else if (!(ITEM_UNITS as readonly string[]).includes(unit)) details.unit = 'EA, SET, L, BOX 중 하나여야 합니다.'
        if (Object.keys(details).length > 0) return invalid(details)
        if (RESERVED_SKUS.includes(sku)) return invalid({ sku: '시스템에서 쓰는 이름이라 SKU로 쓸 수 없습니다.' })
        if (db.items.some((i) => i.sku === sku)) return fail(400, 'ITEM_SKU_DUPLICATED', '이미 사용 중인 SKU입니다.')

        const now = seoulOffsetDateTime()
        const item: MockItem = {
            sku,
            name: text(record.name) as string,
            category: text(record.category) as string,
            unit: unit as ItemUnit,
            unitPrice: record.unitPrice as number,
            safetyStock: record.defaultSafetyStock as number,
            description: text(record.description) || null,
            active: true,
            version: 0,
            createdAt: now,
            updatedAt: now,
        }
        db.items.push(item)
        return ok(toDetail(item), 201)
    }),

    // 부품 수정: 보낸 칸만 바뀌고 version 필수. 순서: 칸 → 404 → SKU, 단위 변경 거절 → version 충돌 409
    // 실제로 바뀐 칸이 있을 때만 version과 수정 시각이 오름(서버와 같음). 비활성 부품도 수정됨(화면은 막음)
    http.patch(`${ITEMS}/:sku`, async ({ request, params }) => {
        const { user, error } = guard(request, HQ)
        if (!user) return error
        const record = await readBody(request, ['sku', 'unit', 'name', 'category', 'description'], ['unitPrice', 'defaultSafetyStock', 'version'])
        if (!record) return formatError()
        const details = fieldProblems(record, true)
        if (record.version == null) details.version = REQUIRED
        if (Object.keys(details).length > 0) return invalid(details)
        const item = findItem(String(params.sku))
        if (!item) return notFound()

        const immutable: Record<string, string> = {}
        if (record.sku != null && normalizeSku(record.sku as string) !== item.sku) immutable.sku = 'SKU는 수정할 수 없습니다.'
        if (record.unit != null && (record.unit as string).trim() !== item.unit) immutable.unit = '단위는 수정할 수 없습니다.'
        if (Object.keys(immutable).length > 0) return fail(400, 'IMMUTABLE_FIELD', '수정할 수 없는 항목입니다.', immutable)
        if (record.version !== item.version) {
            return fail(409, 'ITEM_VERSION_CONFLICT', '다른 사용자가 먼저 수정했습니다. 최신 정보를 다시 불러와 주세요.', {
                currentVersion: item.version,
            })
        }

        const next: MockItem = { ...item }
        if (record.name != null) next.name = text(record.name) as string
        if (record.category != null) next.category = text(record.category) as string
        if (record.unitPrice != null) next.unitPrice = record.unitPrice as number
        if (record.defaultSafetyStock != null) next.safetyStock = record.defaultSafetyStock as number
        if (record.description != null) next.description = text(record.description) || null
        const changed = (['name', 'category', 'unitPrice', 'safetyStock', 'description'] as const).some((f) => next[f] !== item[f])
        if (changed) Object.assign(item, next, { version: item.version + 1, updatedAt: seoulOffsetDateTime() })
        return ok(toDetail(item))
    }),

    // 활성 변경: active는 바꿀 값, 이미 그 상태면 그대로 200. 재고나 진행 중인 주문이 있어도 허용
    // 동시 수정 409는 목에서 재현하지 않음
    http.patch(`${ITEMS}/:sku/activation`, async ({ request, params }) => {
        const { user, error } = guard(request, HQ)
        if (!user) return error
        const body: unknown = await request.json().catch(() => undefined)
        if (typeof body !== 'object' || body === null || Array.isArray(body)) return formatError()
        const active = (body as Record<string, unknown>).active
        if (active == null) return invalid({ active: REQUIRED })
        if (typeof active !== 'boolean') return formatError()
        const item = findItem(String(params.sku))
        if (!item) return notFound()
        if (item.active !== active) Object.assign(item, { active, version: item.version + 1, updatedAt: seoulOffsetDateTime() })
        return ok(toDetail(item))
    }),
]
