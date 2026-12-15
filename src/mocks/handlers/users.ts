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
import { ADMIN_ONLY, ALL_ROLES, HQ, passwordRules, type Role } from '@/shared/lib'
import { currentUser, db, seoulNow, sessions, type MockUser } from '../db'
import { fail, ok, unauthorized } from '../respond'

// 사용자(User/Auth). 파라미터, 칸, 오류 코드는 User/Auth 상세 명세 12/14본 US-01~08. 검사 순서와 문구는 목 가정
// (설계 docs/designs/us-users.md 4장). 사용자는 메모리라 새로고침하면 처음 10명으로 돌아감(세션만 localStorage)
const USERS = `${env.apiBaseUrl}/api/users`
const PAGE_SIZES = [10, 20, 50]
const EMPLOYEE_NUMBER_PATTERN = /^(HQ|BR)\d{3,}$/ // 신규 사번: 접두어 + 숫자 3자리 이상(FR '사번 형식 검증')

const formatError = () => fail(400, 'REQUEST_INVALID_FORMAT', '요청 형식이 올바르지 않습니다.')
const invalid = (details: Record<string, string>) => fail(400, 'VALIDATION_ERROR', '요청 값이 올바르지 않습니다.', details)
const notFound = () => fail(404, 'USER_NOT_FOUND', '사용자를 찾을 수 없습니다.')
const refused = (code: string, message: string) => fail(400, code, message)

// 로그인, 비밀번호 변경 전(PENDING), 역할 순. 사용자 관리는 ADMIN만(US-02~08)
function guard(request: Request) {
    const user = currentUser(request)
    if (!user) return { error: unauthorized() }
    if (user.status === 'PENDING') return { error: fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.') }
    if (!(ADMIN_ONLY as readonly Role[]).includes(user.role)) return { error: fail(403, 'AUTH_ACCESS_DENIED', '이 기능을 사용할 권한이 없습니다.') }
    return { user }
}

const findUser = (employeeNumber: string) => db.users.find((u) => u.employeeNumber === employeeNumber)
const isHqRole = (role: Role) => (HQ as readonly Role[]).includes(role)
const isActiveBranch = (code: string) => db.tenancies.some((t) => t.type === 'BRANCH' && t.code === code && t.active)

// 비밀번호는 빼고 명세의 사용자 상세 필드만 골라 보냄(satisfies: 필드가 빠지거나 남으면 타입 오류)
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

const toRow = ({ employeeNumber, name, tenancyCode, role, status, createdAt }: MockUser): UserRow => ({
    employeeNumber,
    name,
    tenancyCode,
    role,
    status,
    createdAt,
})

const toStatusResult = ({ employeeNumber, status, passwordChangeRequired }: MockUser): UserStatusResult => ({
    employeeNumber,
    status,
    passwordChangeRequired,
})

// 정렬: 명세 '문자열 정렬은 저장된 필드 값 기준'. 권한과 상태는 enum 이름 글자 순(저장 값이 문자열이라고 가정), 이름은 한국어 순,
// 사번, 소속 코드, 가입일은 글자 순. 같은 값은 사번 오름차순(호출하는 쪽에서)
function compare(a: MockUser, b: MockUser, field: UserSortField) {
    if (field === 'name') return a.name.localeCompare(b.name, 'ko')
    return a[field] < b[field] ? -1 : a[field] > b[field] ? 1 : 0
}

// 임시 비밀번호: 공통 비밀번호 정책(8~64자, 영문과 숫자 포함)에 맞게 12자. 헷갈리는 글자(0, O, 1, l, I)는 뺌. 목도 console에 남기지 않음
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

// JSON 객체가 아니거나 글자 칸에 다른 값이 오면 400 REQUEST_INVALID_FORMAT(칸 없음, 창고 목과 같은 방식)
async function readObject(request: Request, textFields: readonly string[]): Promise<Record<string, unknown> | null> {
    const body: unknown = await request.json().catch(() => undefined)
    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null
    const record = body as Record<string, unknown>
    return textFields.some((field) => record[field] != null && typeof record[field] !== 'string') ? null : record
}

// 이름, 직급 검사(등록, 수정 공통). 수정(partial)은 보낸 칸만 봄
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
const optionalText = (value: unknown) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

export const usersHandlers = [
    // US-01 본인 정보: ACTIVE만. 아래 /api/users/:employeeNumber보다 앞에 둠('me'가 사번으로 잡히지 않게, 서버도 고정 경로 먼저)
    http.get(`${USERS}/me`, ({ request }) => {
        const user = currentUser(request)
        if (!user) return unauthorized()
        if (user.status === 'PENDING') {
            return fail(403, 'AUTH_PASSWORD_CHANGE_REQUIRED', '비밀번호를 변경한 후 이용해 주세요.')
        }
        return ok(toDetail(user))
    }),

    // US-02 사용자 목록: 검색(이름 또는 사번 부분 일치), 권한, 소속(코드 완전 일치, 없는 코드는 빈 결과), 상태, 정렬, 페이지.
    // 숫자로 바꿀 수 없는 page, size는 400 REQUEST_INVALID_FORMAT, 범위 밖 값은 400 VALIDATION_ERROR(명세)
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
        if (page < 1) details.page = '1 이상이어야 합니다.'
        if (!PAGE_SIZES.includes(size)) details.size = '10, 20, 50 중 하나여야 합니다.'
        if (keyword.length > 100) details.keyword = '검색어는 100자 이하여야 합니다.'
        if (role !== null && !(ALL_ROLES as readonly string[]).includes(role)) details.role = '알 수 없는 권한입니다.'
        if (tenancyCode !== null && tenancyCode.length > 20) details.tenancyCode = '소속 코드는 20자 이하여야 합니다.'
        if (status !== null && !(USER_STATUSES as readonly string[]).includes(status)) details.status = '알 수 없는 상태입니다.'
        if (!(USER_SORT_FIELDS as readonly string[]).includes(sort)) details.sort = '알 수 없는 정렬 기준입니다.'
        if (direction !== 'asc' && direction !== 'desc') details.direction = 'asc, desc 중 하나여야 합니다.'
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

    // US-03 사용자 상세: 전체 소속의 사용자와 ADMIN 본인도
    http.get(`${USERS}/:employeeNumber`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        return target ? ok(toDetail(target)) : notFound()
    }),

    // US-04 사용자 등록 → 201 PENDING. 형식 → 칸 검사(details, 사번 접두어와 발급 방식 조건 포함) → 권한과 소속 조합 → 활성 지점 → 사번 중복 순(목 가정)
    http.post(USERS, async ({ request }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const record = await readObject(request, ['employeeNumber', 'name', 'position', 'role', 'tenancyCode', 'passwordIssueType', 'password'])
        if (!record) return formatError()
        const details = profileProblems(record, false)
        const employeeNumber = typeof record.employeeNumber === 'string' ? record.employeeNumber.trim() : ''
        const tenancyCode = typeof record.tenancyCode === 'string' ? record.tenancyCode.trim() : ''
        if (!tenancyCode) details.tenancyCode = '소속을 선택해 주세요.'
        else if (tenancyCode.length > 20) details.tenancyCode = '소속 코드는 20자 이하여야 합니다.'
        if (!employeeNumber) details.employeeNumber = '사번을 입력해 주세요.'
        else if (employeeNumber.length > 32) details.employeeNumber = '사번은 32자 이하여야 합니다.'
        else if (!EMPLOYEE_NUMBER_PATTERN.test(employeeNumber)) details.employeeNumber = '사번은 HQ 또는 BR 뒤에 숫자 3자리 이상이어야 합니다.'
        else if (tenancyCode && !employeeNumber.startsWith(tenancyCode === 'HQ' ? 'HQ' : 'BR'))
            details.employeeNumber = '사번 접두어가 소속과 맞지 않습니다.'
        if (!isAssignable(record.role)) details.role = '권한을 선택해 주세요.'
        const issueType = record.passwordIssueType
        if (issueType !== 'AUTO' && issueType !== 'MANUAL') details.passwordIssueType = '비밀번호 발급 방식을 선택해 주세요.'
        if (issueType === 'AUTO' && record.password != null) details.password = '자동 발급이면 비밀번호를 보낼 수 없습니다.'
        if (issueType === 'MANUAL') {
            const rules = passwordRules(typeof record.password === 'string' ? record.password : '')
            if (typeof record.password !== 'string' || record.password === '') details.password = '비밀번호를 입력해 주세요.'
            else if (!rules.length || !rules.letter || !rules.digit) details.password = '비밀번호 규칙에 맞지 않습니다.'
        }
        if (Object.keys(details).length > 0 || !isAssignable(record.role)) return invalid(details)

        const role = record.role
        if (isHqRole(role) !== (tenancyCode === 'HQ')) return refused('USER_ROLE_TENANCY_MISMATCH', '권한과 소속이 맞지 않습니다.')
        if (tenancyCode !== 'HQ' && !isActiveBranch(tenancyCode)) return refused('USER_TENANCY_INVALID', '활성 지점이 아닌 소속입니다.')
        if (findUser(employeeNumber)) return refused('USER_EMPLOYEE_NUMBER_DUPLICATED', '이미 사용 중인 사번입니다.')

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

    // US-05 사용자 정보 수정: 보낸 칸만 바뀜. 사번, 비밀번호, 상태, 변경 의무를 보내면 400 REQUEST_INVALID_FORMAT.
    // ADMIN의 권한이나 소속을 보내면 400 USER_ADMIN_PROTECTED(이름, 직급은 됨). 최종 권한과 소속 조합을 검사하고,
    // 소속을 지금과 다른 지점으로 바꿀 때만 활성 지점인지 봄(명세 '소속을 바꾸지 않는 수정은 Inventory를 호출하지 않는다').
    // 권한이나 소속이 실제로 바뀌면 그 사용자의 세션을 모두 지움(다음 요청 401 → 다시 로그인)
    http.patch(`${USERS}/:employeeNumber`, async ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const record = await readObject(request, ['name', 'position', 'role', 'tenancyCode'])
        if (!record) return formatError()
        if (['employeeNumber', 'password', 'status', 'passwordChangeRequired'].some((field) => field in record)) return formatError()
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        const editable = ['name', 'position', 'role', 'tenancyCode'].filter((field) => field in record)
        if (editable.length === 0) return fail(400, 'VALIDATION_ERROR', '수정할 항목이 없습니다.')
        if (target.role === 'ADMIN' && ('role' in record || 'tenancyCode' in record))
            return refused('USER_ADMIN_PROTECTED', '관리자 계정의 권한과 소속은 변경할 수 없습니다.')

        const details = profileProblems(record, true)
        if ('role' in record && !isAssignable(record.role)) details.role = '권한을 선택해 주세요.'
        if ('tenancyCode' in record) {
            if (isBlank(record.tenancyCode)) details.tenancyCode = '소속을 선택해 주세요.'
            else if ((record.tenancyCode as string).trim().length > 20) details.tenancyCode = '소속 코드는 20자 이하여야 합니다.'
        }
        if (Object.keys(details).length > 0) return invalid(details)

        const role = isAssignable(record.role) ? record.role : target.role
        const tenancyCode = typeof record.tenancyCode === 'string' ? record.tenancyCode.trim() : target.tenancyCode
        if (isHqRole(role) !== (tenancyCode === 'HQ')) return refused('USER_ROLE_TENANCY_MISMATCH', '권한과 소속이 맞지 않습니다.')
        if (tenancyCode !== target.tenancyCode && tenancyCode !== 'HQ' && !isActiveBranch(tenancyCode))
            return refused('USER_TENANCY_INVALID', '활성 지점이 아닌 소속입니다.')

        const moved = role !== target.role || tenancyCode !== target.tenancyCode
        if ('name' in record) target.name = (record.name as string).trim()
        if ('position' in record) target.position = optionalText(record.position)
        target.role = role
        target.tenancyType = isHqRole(role) ? 'HQ' : 'BRANCH'
        target.tenancyCode = tenancyCode
        if (moved) sessions.removeAllOf(target.employeeNumber) // 상태와 변경 의무는 그대로
        return ok(toDetail(target))
    }),

    // US-06 사용자 정지: SUSPENDED로 바꾸고 세션을 모두 지움(변경 의무는 그대로). 이미 정지여도 200. ADMIN 본인은 400
    http.post(`${USERS}/:employeeNumber/suspend`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.role === 'ADMIN') return refused('USER_ADMIN_PROTECTED', '마지막 관리자는 정지할 수 없습니다.')
        target.status = 'SUSPENDED'
        sessions.removeAllOf(target.employeeNumber)
        return ok(toStatusResult(target))
    }),

    // US-07 사용자 정지 해제: 변경 의무가 남았으면 PENDING, 아니면 ACTIVE. 정지가 아니면 지금 상태로 200. 끊긴 세션은 되살리지 않음
    http.post(`${USERS}/:employeeNumber/resume`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.status === 'SUSPENDED') target.status = target.passwordChangeRequired ? 'PENDING' : 'ACTIVE'
        return ok(toStatusResult(target))
    }),

    // US-08 비밀번호 초기화: 새 임시 비밀번호, 세션 모두 지움, 변경 의무 true. 정지면 정지 유지, 아니면 PENDING. ADMIN 본인은 400
    http.post(`${USERS}/:employeeNumber/password-reset`, ({ request, params }) => {
        const { user, error } = guard(request)
        if (!user) return error
        const target = findUser(String(params.employeeNumber))
        if (!target) return notFound()
        if (target.role === 'ADMIN') return refused('USER_ADMIN_PROTECTED', '관리자 계정의 비밀번호는 초기화할 수 없습니다.')
        const issued = temporaryPassword()
        target.password = issued
        target.passwordChangeRequired = true
        if (target.status !== 'SUSPENDED') target.status = 'PENDING'
        sessions.removeAllOf(target.employeeNumber)
        return ok({ ...toStatusResult(target), temporaryPassword: issued } satisfies PasswordResetResult)
    }),
]
