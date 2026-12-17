// 부품(Item) 목. 규칙, 순서, 문구는 Item main 0399572 코드와 같게(ItemController, ItemService, 요청 DTO, GlobalExceptionHandler).
// 칸 검사 문구 중 서버에 가운뎃점이 든 SKU 형식 문구만 쉼표로 바꿔 적음. 설계 docs/designs/im-items.md 4장
import { http } from 'msw/http'
import { ITEM_SORT_FIELDS, ITEM_UNITS, type ActiveItemCount, type ItemDetail, type ItemRow, type ItemSortField, type ItemUnit } from '@/shared/api'
import { env } from '@/shared/config'
import { HQ, type Role } from '@/shared/lib'
import { currentUser, db, seoulOffsetDateTime, type MockItem } from '../db'
import { fail, ok, unauthorized } from '../respond'

const ITEMS = `${env.apiBaseUrl}/api/items`
const PAGE_SIZES = ['10', '20', '50'] // 목록 공통 페이지 크기(설계 8장 Pagination)
const STATUSES = ['ACTIVE', 'INACTIVE', 'ALL']
const SKU_PATTERN = /^[A-Z0-9-]{1,50}$/ // 정리(공백 제거, 대문자) 뒤의 값으로 검사(ItemCreateRequest)
const RESERVED_SKUS = ['CATEGORIES', 'ACTIVE-COUNT'] // 같은 자리의 고정 주소와 겹쳐 SKU로 못 씀(ItemService, DEC-102)
const INT_MAX = 2_147_483_647 // 서버 칸이 int라 넘으면 본문을 못 읽음(400 REQUEST_INVALID_FORMAT)

const REQUIRED = '필수 값입니다.'
const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'ITEM_NOT_FOUND', '부품을 찾을 수 없습니다.')

// 로그인, 비밀번호 변경 전(PENDING), 역할 순(서버 보안 필터가 요청 검사보다 먼저). 조회는 전원(roles 없음), 변경은 본사 세 역할
function guard(request: Request, roles?: readonly Role[]) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (roles && !roles.includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') }
    return { user }
}

// 경로의 SKU도 등록 때와 같이 공백을 지우고 대문자로 바꿔 찾음(ItemService.find)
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

// 코드 순서 비교(서버 부품명, 분류 정렬 규칙 pg_c_utf8과 같음, 한글은 가나다)
const byCode = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0)

// 정렬 값. 단위는 DB enum 선언 순서(EA, SET, L, BOX), 상태는 boolean처럼 비활성(false) → 활성,
// 시각은 같은 꼴(+09:00) 글자라 글자 순서 = 시간 순서
function compare(a: MockItem, b: MockItem, field: ItemSortField) {
    if (field === 'unit') return ITEM_UNITS.indexOf(a.unit) - ITEM_UNITS.indexOf(b.unit)
    if (field === 'defaultSafetyStock') return a.safetyStock - b.safetyStock
    if (field === 'active') return Number(a.active) - Number(b.active)
    return byCode(a[field], b[field]) // name, sku, category, createdAt, updatedAt
}

// ── 등록, 수정 본문 ──
// 글자 칸에 글자가 아닌 값, 숫자 칸에 정수가 아니거나 int를 넘는 값이 오면 서버는 본문을 못 읽음(400 REQUEST_INVALID_FORMAT, details 없음)
async function readBody(request: Request, textFields: readonly string[], intFields: readonly string[]) {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    const badText = textFields.some((f) => record[f] != null && typeof record[f] !== 'string')
    const badInt = intFields.some((f) => record[f] != null && (!Number.isInteger(record[f]) || Math.abs(record[f] as number) > INT_MAX))
    return badText || badInt ? null : record
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : null)

// 이름, 분류, 단가, 기본 안전재고, 설명 검사(등록, 수정 공통 @Valid). 서버는 정리한 값(앞뒤 공백 제거)으로 검사.
// 등록은 늘 필요한 칸이라 빠지면 '필수 값입니다.', 수정은 보낸 칸만 보고 공백만이면 '빈 값으로 바꿀 수 없습니다.'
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
    // 설명: 등록은 정리한 값, 수정은 받은 그대로의 길이(ItemUpdateRequest는 설명을 정리하지 않고 검사)
    const description = typeof record.description === 'string' ? (editing ? record.description : record.description.trim()) : ''
    if (description.length > 500) details.description = '500자 이하로 입력해 주세요.'
    return details
}

export const itemsHandlers = [
    // IT-API-07 활성 부품 수(FR-IT-08) — 본사 역할만(서버 SecurityConfig). DA-01 '총 SKU'.
    // 아래 부품 하나 조회(/api/items/:sku)보다 앞에 둠(MSW는 배열 순서대로 맞춰 봐 'active-count'를 SKU로 받음)
    http.get(`${ITEMS}/active-count`, ({ request }) => {
        const { user, error } = guard(request, HQ)
        if (!user) return error
        return ok({ count: db.items.filter((i) => i.active).length } satisfies ActiveItemCount)
    }),

    // IT-API-06 분류 목록 — 전원. 등록된 분류(비활성 부품 포함)를 중복 없이 코드 순서(가나다). 부품 하나 조회보다 앞에 둠(위와 같은 이유)
    http.get(`${ITEMS}/categories`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const items = [...new Set(db.items.map((i) => i.category))].sort(byCode)
        return ok({ items, totalCount: items.length })
    }),

    // IT-API-02 부품 목록 — 전원. 검색(부품명, SKU 부분 일치, 대소문자 무시), 분류(정확히 일치), 상태(빼면 활성, ALL이면 전체),
    // 정렬(빼면 부품명 오름차순, 값이 같으면 SKU 오름차순), 페이지(FR-IT-03). 빈 값은 기본값(서버 ItemSearchRequest)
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

        // 잘못된 값은 400(서버 @Valid 문구). 화면은 정해진 값만 보내 보통은 오지 않음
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
            // 값이 같으면 SKU 오름차순(방향과 상관없이, 서버 toPageable) — 같은 이름, 다른 규격이 있어 페이지를 넘겨도 순서가 섞이지 않게
            .sort((a, b) => sign * compare(a, b, sortField) || compare(a, b, 'sku'))

        const pageSize = Number(size)
        return ok({
            items: filtered.slice((page - 1) * pageSize, page * pageSize).map(toRow),
            totalCount: filtered.length,
            totalPages: Math.ceil(filtered.length / pageSize),
        })
    }),

    // IT-API-03 부품 상세 — 전원. 비활성 부품도 조회됨
    http.get(`${ITEMS}/:sku`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const item = findItem(String(params.sku))
        return item ? ok(toDetail(item)) : notFound()
    }),

    // IT-API-01 부품 등록 — 본사 세 역할. 서버 순서: 본문 읽기 → 칸 검사(정리한 값) → 예약어 → SKU 중복(details 없음) → 201 + 상세.
    // 새 부품은 활성, version 0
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

    // IT-API-04 부품 수정 — 본사 세 역할. 보낸 칸만 바뀜(빠진 칸과 null은 그대로) + version 필수. 서버 순서: 칸 검사(@Valid) → 404 →
    // SKU나 단위가 지금과 다르면 400 IMMUTABLE_FIELD(같은 값은 통과, details에 칸별 문구) → version 충돌 409(details.currentVersion) → 반영.
    // 설명은 빈 문자열(공백만 포함)이면 지움. 실제로 바뀐 칸이 있을 때만 version과 수정 시각이 오름(JPA는 바뀐 엔티티만 저장).
    // 비활성 부품도 수정됨(DEC-107, 화면은 명세대로 막음)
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

    // IT-API-05 활성 변경 — 본사 세 역할. 본문 { active }(바꿀 값). 이미 그 상태면 바꾸지 않고 200. 응답은 부품 상세 전체.
    // 재고가 남았거나 진행 중인 주문에 있어도 허용(D-08). 동시 수정 409는 목에서 재현하지 않음(점검은 응답 바꿔치기로)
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
