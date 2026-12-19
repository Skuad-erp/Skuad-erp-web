import { http } from 'msw/http'
import {
    ASSIGNABLE_ROLES,
    USER_SORT_FIELDS,
    USER_STATUSES,
    type CreatedUser,
    type PasswordResetResult,
    type UserDetail,
    type UserRow,
    type UserSortField,
    type UserStatusResult,
} from '@/shared/api'
import { env } from '@/shared/config'
import { ADMIN_ONLY, ALL_ROLES, HQ, type Role } from '@/shared/lib'
import { currentUser, db, seoulNow, sessions, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 사용자 목. 오류 코드, 문구, 검사 순서는 서버(User/Auth)와 같게. 칸 검사는 걸린 칸을 모두 details로
// 메모리라 새로고침하면 처음 10명으로 돌아감
const USERS = `${env.apiBaseUrl}/api/users`
const PAGE_SIZES = [10, 20, 50]
const EMPLOYEE_NUMBER_PATTERN = /^(HQ|BR)\d{3,}$/ // 신규 사번: 접두어 + 숫자 3자리 이상

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details?: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'USER_NOT_FOUND', '사용자를 찾을 수 없습니다.')
const refused = (code: string, message: string) => fail(400, code, message)
const roleTenancyMismatch = () => refused('USER_ROLE_TENANCY_MISMATCH', '역할과 소속이 일치하지 않습니다.')
const tenancyInvalid = () => refused('USER_TENANCY_INVALID', '사용할 수 없는 소속입니다.')
// 관리자 보호는 역할, 소속 변경과 정지, 초기화가 같은 문구
const adminProtected = () => refused('USER_ADMIN_PROTECTED', '관리자 본인의 역할 및 소속 변경, 정지 및 비밀번호 초기화는 불가능합니다.')

// 로그인, PENDING, 역할 순으로 검사. 사용자 관리는 ADMIN만
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (!(ADMIN_ONLY as readonly Role[]).includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '접근 권한이 없습니다.') }
    return { user }
}

const findUser = (employeeNumber: string) => db.users.find((u) => u.employeeNumber === employeeNumber)
const isHqRole = (role: Role) => (HQ as readonly Role[]).includes(role)
const isActiveBranch = (code: string) => db.tenancies.some((t) => t.type === 'BRANCH' && t.code === code && t.active)

// 비밀번호는 빼고 상세 필드만 보냄(satisfies로 빠지거나 남는 필드를 잡음)
function toDetail(user: MockUser): UserDetail {
    return {
        employeeNumber: user.employeeNumber,
        name: user.name,
        position: user.position,
        role: user.role,
        tenancyType: user.tenancyType,
        tenancyCode: user.tenancyCode,
        status: user.status,
        createdAt: user.createdAt,
        lastLoginAt: user.lastLoginAt,
        passwordChangedAt: user.passwordChangedAt,
        passwordChangeRequired: user.passwordChangeRequired,
    } satisfies UserDetail
}

const toRow = ({ employeeNumber, name, tenancyCode, role, status, lastLoginAt }: MockUser): UserRow => ({
    employeeNumber,
    name,
    tenancyCode,
    role,
    status,
    lastLoginAt,
})

const toStatusResult = ({ employeeNumber, status, passwordChangeRequired }: MockUser): UserStatusResult => ({
    employeeNumber,
    status,
    passwordChangeRequired,
})

// 이름은 한국어 순, 나머지는 저장된 값의 글자 순(권한과 상태는 enum 이름으로 저장된다고 가정)
// 로그인 이력 없음은 가장 오래된 값으로 봄(서버와 같게 오래된 순 맨 앞, 최근 순 맨 뒤)
function compare(a: MockUser, b: MockUser, field: UserSortField) {
    if (field === 'name') return a.name.localeCompare(b.name, 'ko')
    const [x, y] = [a[field] ?? '', b[field] ?? '']
    return x < y ? -1 : x > y ? 1 : 0
}

// 임시 비밀번호 12자(영문과 숫자 포함). 헷갈리는 글자(0, O, 1, l, I)는 뺌
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'
const DIGITS = '23456789'
function temporaryPassword() {
    const all = LETTERS + DIGITS
    const random = crypto.getRandomValues(new Uint32Array(12))
    const chars = Array.from(random, (n) => all[n % all.length])
    chars[random[0] % 6] = LETTERS[random[1] % LETTERS.length] // 앞 절반에 영문 하나
    chars[6 + (random[2] % 6)] = DIGITS[random[3] % DIGITS.length] // 뒤 절반에 숫자 하나
    return chars.join('')
}

// ── 등록, 수정 본문 ──
const isBlank = (value: unknown) => typeof value !== 'string' || value.trim() === ''

// JSON 객체가 아니거나 글자 칸에 다른 값이 오면 null(형식 오류)
async function readObject(request: Request, textFields: readonly string[]): Promise<Record<string, unknown> | null> {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    return textFields.some((field) => record[field] != null && typeof record[field] !== 'string') ? null : record
}

// 이름, 직급 검사. 수정(partial)은 보낸 칸만 봄
function profileProblems(record: Record<string, unknown>, partial: boolean) {
    const sent = (field: string) => !partial || field in record
    const details: Record<string, string> = {}
    if (sent('name')) {
        if (isBlank(record.name)) details.name = '이름을 입력해 주세요.'
        else if ((record.name as string).trim().length > 30) details.name = '이름은 30자 이하여야 합니다.'
    }
    if (typeof record.position === 'string' && record.position.trim().length > 20) details.position = '직급은 20자 이하여야 합니다.'
    return details
}

const isAssignable = (value: unknown): value is (typeof ASSIGNABLE_ROLES)[number] =>
    (ASSIGNABLE_ROLES as readonly unknown[]).includes(value)

// 역할과 소속 칸 검사. 등록은 늘, 수정은 보낸 칸만
function affiliationProblems(record: Record<string, unknown>, partial: boolean) {
    const sent = (field: string) => !partial || field in record
    const details: Record<string, string> = {}
    if (sent('role')) {
        if (record.role == null) details.role = '역할을 입력해 주세요.'
        else if (!isAssignable(record.role)) details.role = '역할이 올바르지 않습니다.'
    }
    if (sent('tenancyCode')) {
        if (isBlank(record.tenancyCode)) details.tenancyCode = '소속 코드를 입력해 주세요.'
        else if ((record.tenancyCode as string).length > 20) details.tenancyCode = '소속 코드는 20자 이하여야 합니다.'
    }
    return details
}

// 직접 입력 비밀번호. 서버처럼 처음 걸린 규칙 하나
function passwordProblem(value: unknown) {
    if (typeof value !== 'string' || value.trim() === '') return '비밀번호를 입력해 주세요.'
    if (value.length > 64) return '비밀번호는 64자 이하여야 합니다.'
    if (value.length < 8) return '비밀번호는 8자 이상이어야 합니다.'
    if (new TextEncoder().encode(value).length > 72) return '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'
    if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return '비밀번호는 영문과 숫자를 각각 1자 이상 포함해야 합니다.'
    return null
}
const optionalText = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

export const usersHandlers = [
    // 본인 정보. :employeeNumber보다 앞에 둬야 'me'가 사번으로 잡히지 않음
    http.get(`${USERS}/me`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') {
            return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        }
        return ok(toDetail(user))
    }),

    // 사용자 목록. 숫자가 아닌 page, size는 형식 오류, 범위 밖 값은 VALIDATION_ERROR
    http.get(USERS, ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const q = new URL(request.url).searchParams
        const page = Number(q.get('page') ?? '1')
        const size = Number(q.get('size') ?? '20')
        if (!Number.isInteger(page) || !Number.isInteger(size)) return formatError()
        const keyword = q.get('keyword')?.trim() ?? ''
        const role = q.get('role')
        const tenancyCode = q.get('tenancyCode')
        const status = q.get('status')
        const sort = q.get('sort') ?? 'employeeNumber'
        const direction = q.get('direction') ?? 'asc'
        const details: Record<string, string> = {}
        if (page < 1) details.page = '페이지 번호는 1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '페이지 크기는 10, 20, 50 중 하나여야 합니다.'
        if (keyword.length > 100) details.keyword = '검색어는 100자 이하여야 합니다.'
        if (role !== null && !(ALL_ROLES as readonly string[]).includes(role)) details.role = '역할이 올바르지 않습니다.'
        if (tenancyCode !== null && tenancyCode.length > 20) details.tenancyCode = '소속 코드는 20자 이하여야 합니다.'
        if (status !== null && !(USER_STATUSES as readonly string[]).includes(status)) details.status = '상태가 올바르지 않습니다.'
        if (!(USER_SORT_FIELDS as readonly string[]).includes(sort)) details.sort = '정렬 항목이 올바르지 않습니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = '정렬 순서는 asc(오름차순) 또는 desc(내림차순)여야 합니다.'
        if (Object.keys(details).length > 0) return invalid(details)

        const lower = keyword.toLowerCase()
        const sign = direction === 'desc' ? -1 : 1
        const rows = db.users
            .filter((u) => !lower || u.name.toLowerCase().includes(lower) || u.employeeNumber.toLowerCase().includes(lower))
            .filter((u) => role === null || u.role === role)
            .filter((u) => tenancyCode === null || u.tenancyCode === tenancyCode)
            .filter((u) => status === null || u.status === status)
            .sort((a, b) => sign * compare(a, b, sort as UserSortField) || a.employeeNumber.localeCompare(b.employeeNumber))
            .map(toRow)
        return ok({
            items: rows.slice((page - 1) * size, page * size),
            totalCount: rows.length,
            totalPages: Math.ceil(rows.length / size),
        })
    }),

    // 사용자 상세: 전체 소속, ADMIN 본인도
    http.get(`${USERS}/:employeeNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        return target ? ok(toDetail(target)) : notFound()
    }),

    // 사용자 등록(PENDING으로 시작). 형식 → 칸 → 역할과 소속 조합 → 사번 중복 → 활성 지점 순
    http.post(USERS, async ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const record = await readObject(request, ['employeeNumber', 'name', 'position', 'role', 'tenancyCode', 'passwordIssueType', 'password'])
        if (!record) return formatError()
        const details = { ...profileProblems(record, false), ...affiliationProblems(record, false) }
        const employeeNumber = typeof record.employeeNumber === 'string' ? record.employeeNumber.trim() : ''
        const tenancyCode = typeof record.tenancyCode === 'string' ? record.tenancyCode.trim() : ''
        if (!employeeNumber) details.employeeNumber = '사번을 입력해 주세요.'
        else if (employeeNumber.length > 32) details.employeeNumber = '사번은 32자 이하여야 합니다.'
        else if (!EMPLOYEE_NUMBER_PATTERN.test(employeeNumber)) details.employeeNumber = '사번은 HQ 또는 BR 뒤에 숫자 3자리 이상이어야 합니다.'
        // 사번 접두어는 소속이 아니라 역할과 비교
        else if (typeof record.role === 'string') {
            const hqNumber = employeeNumber.startsWith('HQ')
            if ((hqNumber && record.role.startsWith('BRANCH_')) || (!hqNumber && record.role.startsWith('HQ_')))
                details.employeeNumber = '사번 접두어가 역할과 일치하지 않습니다.'
        }
        const issueType = record.passwordIssueType
        if (issueType == null) details.passwordIssueType = '비밀번호 발급 방식을 입력해 주세요.'
        else if (issueType !== 'AUTO' && issueType !== 'MANUAL') details.passwordIssueType = '비밀번호 발급 방식은 AUTO 또는 MANUAL이어야 합니다.'
        if (issueType === 'AUTO' && record.password != null) details.password = '자동 발급에서는 비밀번호를 입력하지 않습니다.'
        const passwordError = issueType === 'MANUAL' ? passwordProblem(record.password) : null
        if (passwordError) details.password = passwordError
        if (Object.keys(details).length > 0 || !isAssignable(record.role)) return invalid(details)

        const role = record.role
        if (isHqRole(role) !== (tenancyCode === 'HQ')) return roleTenancyMismatch()
        if (findUser(employeeNumber)) return refused('USER_EMPLOYEE_NUMBER_DUPLICATED', '이미 사용 중인 사번입니다.')
        if (tenancyCode !== 'HQ' && !isActiveBranch(tenancyCode)) return tenancyInvalid()

        const issued = issueType === 'AUTO' ? temporaryPassword() : null
        db.users.push({
            employeeNumber,
            name: (record.name as string).trim(),
            position: optionalText(record.position),
            role,
            tenancyType: isHqRole(role) ? 'HQ' : 'BRANCH',
            tenancyCode,
            status: 'PENDING',
            passwordChangeRequired: true,
            password: issued ?? (record.password as string),
            createdAt: seoulNow().slice(0, 10),
            lastLoginAt: null,
            passwordChangedAt: null,
        })
        return ok({ employeeNumber, status: 'PENDING', passwordChangeRequired: true, temporaryPassword: issued } satisfies CreatedUser, 201)
    }),

    // 사용자 수정: 보낸 칸만 바뀜. 형식 → 칸 → 없는 사용자 → 관리자 보호 → 역할과 소속 조합 → 활성 지점 순
    // 소속을 다른 지점으로 바꿀 때만 활성 지점인지 봄. 역할이나 소속이 실제로 바뀌면 그 사용자의 세션을 모두 지움(다음 요청 401)
    http.patch(`${USERS}/:employeeNumber`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const record = await readObject(request, ['name', 'position', 'role', 'tenancyCode'])
        if (!record) return formatError()
        if (['employeeNumber', 'password', 'status', 'passwordChangeRequired'].some((field) => field in record)) return formatError()
        // 고칠 칸이 하나도 없으면 칸 이름 없이 400
        if (!['name', 'position', 'role', 'tenancyCode'].some((field) => field in record)) return invalid()
        const details = { ...profileProblems(record, true), ...affiliationProblems(record, true) }
        if (Object.keys(details).length > 0) return invalid(details)
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()

        const role = isAssignable(record.role) ? record.role : target.role
        const tenancyCode = typeof record.tenancyCode === 'string' ? record.tenancyCode.trim() : target.tenancyCode
        // 관리자는 역할을 보내거나 소속을 바꾸면 거절(같은 소속을 보내는 것은 됨)
        if (target.role === 'ADMIN' && ('role' in record || tenancyCode !== target.tenancyCode)) return adminProtected()
        if (isHqRole(role) !== (tenancyCode === 'HQ')) return roleTenancyMismatch()
        if (tenancyCode !== target.tenancyCode && tenancyCode !== 'HQ' && !isActiveBranch(tenancyCode)) return tenancyInvalid()

        const moved = role !== target.role || tenancyCode !== target.tenancyCode
        if ('name' in record) target.name = (record.name as string).trim()
        if ('position' in record) target.position = optionalText(record.position)
        target.role = role
        target.tenancyType = isHqRole(role) ? 'HQ' : 'BRANCH'
        target.tenancyCode = tenancyCode
        if (moved) sessions.removeAllOf(target.employeeNumber) // 상태와 변경 의무는 그대로
        return ok(toDetail(target))
    }),

    // 사용자 정지: 세션을 모두 지움(변경 의무는 그대로). 이미 정지여도 200
    http.post(`${USERS}/:employeeNumber/suspend`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.role === 'ADMIN') return adminProtected()
        target.status = 'SUSPENDED'
        sessions.removeAllOf(target.employeeNumber)
        return ok(toStatusResult(target))
    }),

    // 정지 해제: 변경 의무가 남았으면 PENDING, 아니면 ACTIVE. 정지가 아니면 지금 상태로 200
    http.post(`${USERS}/:employeeNumber/resume`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.status === 'SUSPENDED') target.status = target.passwordChangeRequired ? 'PENDING' : 'ACTIVE'
        return ok(toStatusResult(target))
    }),

    // 비밀번호 초기화: 정지면 정지 유지, 아니면 PENDING
    http.post(`${USERS}/:employeeNumber/password-reset`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.role === 'ADMIN') return adminProtected()
        const issued = temporaryPassword()
        target.password = issued
        target.passwordChangeRequired = true
        if (target.status !== 'SUSPENDED') target.status = 'PENDING'
        sessions.removeAllOf(target.employeeNumber)
        return ok({ ...toStatusResult(target), temporaryPassword: issued } satisfies PasswordResetResult)
    }),
]
