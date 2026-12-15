import { http } from 'msw/http'
import {
    WAREHOUSE_SORT_FIELDS,
    WAREHOUSE_TYPES,
    type WarehouseDetail,
    type WarehouseOption,
    type WarehouseRow,
    type WarehouseSortField,
    type WarehouseType,
} from '@/shared/api'
import { env } from '@/shared/config'
import { HQ_MANAGERS, type Role } from '@/shared/lib'
import { currentUser, db, type MockWarehouse } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 창고(Inventory). 칸 이름, 파라미터, 코드 중복(400 WAREHOUSE_CODE_DUPLICATED), 수정 409와 IMMUTABLE_FIELD, '보낸 칸만 바뀜'은
// 길선아 12/15 공유대로. 검사 순서, 문구, 활성 변경 본문과 거절 코드는 아직 목 가정(설계 docs/designs/wh-warehouses.md 4장).
// 목 DB(MockWarehouse)는 다른 목과 같이 warehouseCode로 두고 응답만 서버 칸 이름(code)으로 바꿈
const WAREHOUSES = `${env.apiBaseUrl}/api/warehouses`
const PAGE_SIZES = ['10', '20', '50'] // 창고 목록은 최대 50(WH-API-02)
const CODE_PATTERN = /^WH-(HQ|BR)-\d{3,}$/ // 신규 코드: 접두어 + 숫자 3자리 이상(FR-WH-01)
const PREFIX: Record<WarehouseType, string> = { HQ: 'WH-HQ-', BRANCH: 'WH-BR-' }

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'WAREHOUSE_NOT_FOUND', '창고를 찾을 수 없습니다.') // 서버 WarehouseErrorCode 문구
const refused = (code: string, message: string) => fail(400, code, message)

// 로그인, 비밀번호 변경 전(PENDING), 역할 순. 조회는 전원(roles 없음), 변경은 ADMIN, HQ_MANAGER(WH-API-01, 04, 05 '관리 권한')
function guard(request: Request, roles?: readonly Role[]) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (roles && !roles.includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '이 기능을 사용할 권한이 없습니다.') }
    return { user }
}

const findWarehouse = (code: string) => db.warehouses.find((w) => w.warehouseCode === code)
const isActiveHq = (code: string) => db.warehouses.some((w) => w.warehouseCode === code && w.type === 'HQ' && w.active)

function toRow({ warehouseCode, name, type, supplyWarehouseCode, address, active }: MockWarehouse): WarehouseRow {
    return {
        code: warehouseCode,
        name,
        type,
        supplyWarehouse: supplyWarehouseCode
            ? { code: supplyWarehouseCode, name: findWarehouse(supplyWarehouseCode)?.name ?? supplyWarehouseCode }
            : null,
        address,
        active,
    }
}
const toDetail = (warehouse: MockWarehouse): WarehouseDetail => ({ ...toRow(warehouse), version: warehouse.version })

// 정렬 값 — 유형은 서버 enum 순서(본사 → 지점, DB ENUM도 같은 순서), 상태는 DB boolean처럼 비활성(false) → 활성,
// 글자는 한국어 순. 같으면 코드 순
function compare(a: MockWarehouse, b: MockWarehouse, field: WarehouseSortField) {
    if (field === 'type') return WAREHOUSE_TYPES.indexOf(a.type) - WAREHOUSE_TYPES.indexOf(b.type)
    if (field === 'active') return Number(a.active) - Number(b.active)
    if (field === 'code') return a.warehouseCode.localeCompare(b.warehouseCode)
    return a.name.localeCompare(b.name, 'ko')
}
// 선택 목록 순서: 본사 창고 먼저, 코드 오름차순(12/15 공유)
const optionOrder = (a: MockWarehouse, b: MockWarehouse) => b.type.localeCompare(a.type) || a.warehouseCode.localeCompare(b.warehouseCode)

// ── 등록, 수정 본문 ──
const isBlank = (value: unknown) => typeof value !== 'string' || value.trim() === ''
const optionalText = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value : null)

// 이름, 주소, 담당 창고 검사(등록, 수정 공통). 담당 창고는 지점이면 필수(활성 본사 창고), 본사면 금지(FR-WH-01, 03).
// 수정(current 있음)은 보낸 칸만 봄('보낸 칸만 바뀜'). 담당 창고를 지금 값 그대로 보내면 활성 검사를 하지 않음: 비활성 지점의
// 비활성 본사 창고처럼 안 바꾼 값까지 막지 않게(목 가정). 등록에서 유형을 모르면(유형이 빠짐) 담당 창고는 보지 않음
function editableProblems(record: Record<string, unknown>, type: WarehouseType | null, current: MockWarehouse | null) {
    const sent = (field: string) => current === null || field in record
    const details: Record<string, string> = {}
    if (sent('name')) {
        if (isBlank(record.name)) details.name = '창고명을 입력해 주세요.'
        else if ((record.name as string).length > 50) details.name = '창고명은 50자 이하여야 합니다.'
    }
    if (typeof record.address === 'string' && record.address.length > 200) details.address = '주소는 200자 이하여야 합니다.'
    const supply = optionalText(record.supplyWarehouseCode)
    if (type === 'HQ' && supply !== null) details.supplyWarehouseCode = '본사 창고는 담당 창고를 지정할 수 없습니다.'
    if (type === 'BRANCH' && sent('supplyWarehouseCode')) {
        if (supply === null) details.supplyWarehouseCode = '담당 본사 창고를 선택해 주세요.'
        else if (supply !== current?.supplyWarehouseCode && !isActiveHq(supply)) details.supplyWarehouseCode = '활성 본사 창고를 선택해 주세요.'
    }
    return details
}

// JSON 객체가 아니거나 글자 칸에 다른 값이 오면 400 REQUEST_INVALID_FORMAT(칸 없음, 공급사 목과 같은 방식)
async function readObject(request: Request, textFields: readonly string[]): Promise<Record<string, unknown> | null> {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    return textFields.some((field) => record[field] != null && typeof record[field] !== 'string') ? null : record
}

export const warehousesHandlers = [
    // WH-API-06 재고 조회용 창고 선택 — 전원, 활성 창고만, 지점은 자기 지점만. 본사 먼저 코드 순. data는 소속 목록과 같은 { items, totalCount }
    http.get(`${WAREHOUSES}/options`, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const items = db.warehouses
            .filter((w) => w.active && (user.tenancyType === 'HQ' || w.warehouseCode === user.tenancyCode))
            .sort(optionOrder)
            .map((w): WarehouseOption => ({ code: w.warehouseCode, name: w.name, type: w.type }))
        return ok({ items, totalCount: items.length })
    }),

    // WH-API-02 창고 목록 — 전원(메인 API 명세. 지점도 자기 지점만으로 줄이지 않음).
    // 검색(창고명, 코드 부분 일치), 유형, 상태(빼면 활성, ALL이면 전체 — #97 결정 A), 정렬(빼면 코드 오름차순), 페이지
    http.get(WAREHOUSES, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const page = Number(q.get('page') ?? '1')
        const size = q.get('size') ?? '20'
        const status = q.get('status') ?? 'ACTIVE'
        const type = q.get('type')
        const sort = q.get('sort')
        const direction = q.get('direction') ?? 'asc'
        const details: Record<string, string> = {}
        if (!Number.isInteger(page) || page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (!['ACTIVE', 'INACTIVE', 'ALL'].includes(status)) details.status = '알 수 없는 상태입니다.'
        if (type !== null && !(WAREHOUSE_TYPES as readonly string[]).includes(type)) details.type = '알 수 없는 창고 유형입니다.'
        if (sort !== null && !(WAREHOUSE_SORT_FIELDS as readonly string[]).includes(sort)) details.sort = '알 수 없는 정렬 기준입니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc, desc 중 하나여야 합니다.'
        if (Object.keys(details).length > 0) return invalid(details)

        const keyword = q.get('keyword')?.trim().toLowerCase() ?? ''
        const sign = direction === 'desc' ? -1 : 1
        const rows = db.warehouses
            .filter((w) => status === 'ALL' || w.active === (status === 'ACTIVE'))
            .filter((w) => type === null || w.type === type)
            .filter((w) => !keyword || w.name.toLowerCase().includes(keyword) || w.warehouseCode.toLowerCase().includes(keyword))
            .sort((a, b) => sign * compare(a, b, (sort ?? 'code') as WarehouseSortField) || a.warehouseCode.localeCompare(b.warehouseCode))
            .map(toRow)
        const pageSize = Number(size)
        return ok({
            items: rows.slice((page - 1) * pageSize, page * pageSize),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / pageSize),
        })
    }),

    // WH-API-03 창고 상세 — 전원. 목록 값 + version. 위의 /options가 먼저 맞으므로 코드 'options'는 여기에 안 옴(서버도 고정 경로 먼저)
    http.get(`${WAREHOUSES}/:code`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const warehouse = findWarehouse(String(params.code))
        return warehouse ? ok(toDetail(warehouse)) : notFound()
    }),

    // WH-API-01 창고 등록 — 관리 권한. 형식 → 칸 검사(details) → 코드 중복 순. 코드 중복은 400 WAREHOUSE_CODE_DUPLICATED(12/15 공유,
    // details 없음 — 있는지 모름. 웹은 코드로 칸을 찾음)
    http.post(WAREHOUSES, async ({ request }) => {
        const { user, error } = guard(request, HQ_MANAGERS)
        if (!user) return error
        const record = await readObject(request, ['code', 'name', 'type', 'supplyWarehouseCode', 'address'])
        if (!record) return formatError()
        const type = (WAREHOUSE_TYPES as readonly unknown[]).includes(record.type) ? (record.type as WarehouseType) : null
        const details = editableProblems(record, type, null)
        if (!type) details.type = '창고 유형을 선택해 주세요.'
        const code = typeof record.code === 'string' ? record.code.trim() : ''
        if (!code) details.code = '창고 코드를 입력해 주세요.'
        else if (code.length > 20) details.code = '창고 코드는 20자 이하여야 합니다.'
        else if (!CODE_PATTERN.test(code)) details.code = '창고 코드는 WH-HQ- 또는 WH-BR- 뒤에 숫자 3자리 이상이어야 합니다.'
        else if (type && !code.startsWith(PREFIX[type])) details.code = '창고 코드 접두어가 창고 유형과 맞지 않습니다.'
        if (Object.keys(details).length > 0 || !type) return invalid(details)
        if (findWarehouse(code)) return refused('WAREHOUSE_CODE_DUPLICATED', '이미 등록된 창고 코드입니다.')

        const warehouse: MockWarehouse = {
            warehouseCode: code,
            name: record.name as string,
            type,
            active: true, // 새 창고는 활성(FR-WH-01)
            supplyWarehouseCode: type === 'BRANCH' ? optionalText(record.supplyWarehouseCode) : null,
            address: optionalText(record.address),
            version: 0,
        }
        db.warehouses.push(warehouse)
        return ok(toDetail(warehouse), 201)
    }),

    // WH-API-04 창고 정보 수정 — 관리 권한. 보낸 칸만 바뀜(창고명, 주소, 담당 창고(지점만)) + version 필수(12/15 공유).
    // 코드나 유형을 보내면 400 IMMUTABLE_FIELD(D-09). 404 → 형식 → 바꿀 수 없는 칸 → version 빠짐 → 칸 검사 → version 충돌(409,
    // details.currentVersion) 순은 목 가정. 주소 null은 지움으로 봄(가정, handoff 7장 길선아)
    http.patch(`${WAREHOUSES}/:code`, async ({ request, params }) => {
        const { user, error } = guard(request, HQ_MANAGERS)
        if (!user) return error
        const warehouse = findWarehouse(String(params.code))
        if (!warehouse) return notFound()
        const record = await readObject(request, ['name', 'supplyWarehouseCode', 'address'])
        if (!record) return formatError()
        if ('code' in record || 'type' in record) return refused('IMMUTABLE_FIELD', '창고 코드와 유형은 바꿀 수 없습니다.')
        if (typeof record.version !== 'number') return invalid({ version: 'version을 보내 주세요.' })
        const details = editableProblems(record, warehouse.type, warehouse)
        if (Object.keys(details).length > 0) return invalid(details)
        if (record.version !== warehouse.version) {
            return fail(409, 'WAREHOUSE_VERSION_CONFLICT', '다른 사용자가 먼저 수정했습니다. 최신 정보를 확인한 뒤 다시 수정해 주세요.', {
                currentVersion: warehouse.version,
            })
        }
        if ('name' in record) warehouse.name = record.name as string
        if ('address' in record) warehouse.address = optionalText(record.address)
        if ('supplyWarehouseCode' in record) warehouse.supplyWarehouseCode = optionalText(record.supplyWarehouseCode) // 본사는 위에서 거름
        warehouse.version += 1
        return ok(toDetail(warehouse))
    }),

    // WH-API-05 활성 변경 — 관리 권한. 본문 { active }(바꿀 값). 지금 값과 같으면 그대로 성공. 응답 { code, active }는 가정(공유 전).
    // 비활성 거절 순서(FR-WH-04, AC-12): 재고 남음(400 WAREHOUSE_HAS_STOCK) → 지점으로 출고된 도착 대기 → 활성 지점의 담당 본사 창고
    // → 마지막 활성 본사 창고. 지점 재활성은 담당 본사 창고가 활성일 때만. 명세가 코드를 정하지 않은 거절은 목 가정 코드.
    // 출고 처리 중 보류(409 WAREHOUSE_DEACTIVATION_PENDING)는 목에 '처리 중' 상태가 없어 재현하지 않음(점검은 응답 바꿔치기로)
    http.patch(`${WAREHOUSES}/:code/activation`, async ({ request, params }) => {
        const { user, error } = guard(request, HQ_MANAGERS)
        if (!user) return error
        const body: unknown = await request.json().catch(() => undefined)
        if (typeof body !== 'object' || body === null || Array.isArray(body)) return formatError()
        const active = (body as Record<string, unknown>).active
        if (active == null) return invalid({ active: '활성 여부를 입력해 주세요.' })
        if (typeof active !== 'boolean') return formatError()
        const warehouse = findWarehouse(String(params.code))
        if (!warehouse) return notFound()
        const done = () => ok({ code: warehouse.warehouseCode, active: warehouse.active })
        if (warehouse.active === active) return done()

        const code = warehouse.warehouseCode
        if (!active) {
            if (db.stocks.some((s) => s.warehouseCode === code && s.currentQuantity > 0)) {
                return refused('WAREHOUSE_HAS_STOCK', '재고가 남아 있는 창고는 비활성으로 바꿀 수 없습니다.')
            }
            if (warehouse.type === 'BRANCH' && db.salesOrders.some((o) => o.toWarehouseCode === code && o.status === 'SHIPPED')) {
                return refused('WAREHOUSE_ARRIVAL_PENDING', '도착을 기다리는 발주가 있어 비활성으로 바꿀 수 없습니다.')
            }
            if (warehouse.type === 'HQ' && db.warehouses.some((w) => w.active && w.type === 'BRANCH' && w.supplyWarehouseCode === code)) {
                return refused('WAREHOUSE_SUPPLY_IN_USE', '활성 지점의 담당 본사 창고는 비활성으로 바꿀 수 없습니다.')
            }
            if (warehouse.type === 'HQ' && !db.warehouses.some((w) => w.active && w.type === 'HQ' && w.warehouseCode !== code)) {
                return refused('WAREHOUSE_LAST_HQ', '마지막 활성 본사 창고는 비활성으로 바꿀 수 없습니다.')
            }
        } else if (warehouse.type === 'BRANCH' && !isActiveHq(warehouse.supplyWarehouseCode ?? '')) {
            return refused('WAREHOUSE_SUPPLY_INACTIVE', '담당 본사 창고가 비활성이라 지점을 재활성할 수 없습니다.')
        }
        warehouse.active = active
        return done()
    }),
]
