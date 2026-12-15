// US-02 사용자 추가, US-04 정보 수정 양식. 설계 docs/designs/us-users.md 2장. 칸 이름 = API 요청 필드 이름(서버 400 details 키를 그대로 칸에 붙임).
// 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버(User/Auth 상세 명세 US-04, 05 규칙을 옮김). 문구는 목과 같게
import { z } from 'zod'
import type { AssignableRole, CreateUserBody, PasswordIssueType, UpdateUserBody, UserDetail } from '@/shared/api'
import { newPasswordSchema } from '@/shared/lib'

export const USER_FORM_FIELDS = ['employeeNumber', 'name', 'position', 'tenancyCode', 'role', 'passwordIssueType', 'password'] as const

// 길이 제한(US-04, 05)
export const EMPLOYEE_NUMBER_MAX = 32
export const NAME_MAX = 30
export const POSITION_MAX = 20

// 입력 중에는 모두 문자열(소속, 권한은 고르기 전 '', 직급 null은 빈칸으로)
export type UserForm = {
    employeeNumber: string
    name: string
    position: string
    tenancyCode: string
    role: AssignableRole | ''
    passwordIssueType: PasswordIssueType
    password: string // 직접 입력(MANUAL)일 때만 보냄
}

// 발급 방식 기본값은 자동: 관리자가 비밀번호를 정해 전하는 것보다 서버가 만든 임시 비밀번호가 안전하고, 직접 입력은 고르면 칸이 열림
export const EMPTY_USER_FORM: UserForm = {
    employeeNumber: '',
    name: '',
    position: '',
    tenancyCode: '',
    role: '',
    passwordIssueType: 'AUTO',
    password: '',
}

// 수정: 모달을 열며 받은 상세로 채움. ADMIN은 권한, 소속이 읽기 전용이라 양식에 넣지 않음(role '', 보내지도 않음)
export const userFormOf = (user: UserDetail): UserForm => ({
    ...EMPTY_USER_FORM,
    employeeNumber: user.employeeNumber,
    name: user.name,
    position: user.position ?? '',
    tenancyCode: user.tenancyCode,
    role: user.role === 'ADMIN' ? '' : user.role,
})

// 소속 종류: 본사는 코드 HQ 하나, 그 밖은 지점 창고 코드(소속 목록 TN-API-01)
export type TenancyType = 'HQ' | 'BRANCH'
export const tenancyTypeOf = (tenancyCode: string): TenancyType | null => (tenancyCode === '' ? null : tenancyCode === 'HQ' ? 'HQ' : 'BRANCH')

// 정할 것 C1: 소속을 고르면 권한 선택지를 그 종류로 좁힘(본사 역할은 HQ, 지점 역할은 지점, US-04 '역할과 소속 조합')
export const ROLES_BY_TENANCY: Record<TenancyType, readonly AssignableRole[]> = {
    HQ: ['HQ_MANAGER', 'HQ_STAFF'],
    BRANCH: ['BRANCH_MANAGER', 'BRANCH_STAFF'],
}

// 사번: HQ 또는 BR 뒤 숫자 3자리 이상, 접두어가 소속과 맞아야 함(US-04)
const EMPLOYEE_NUMBER_PATTERN = /^(HQ|BR)\d{3,}$/
const EMPLOYEE_PREFIX: Record<TenancyType, string> = { HQ: 'HQ', BRANCH: 'BR' }
export const employeeNumberPlaceholderOf = (tenancyCode: string) => {
    const type = tenancyTypeOf(tenancyCode)
    return type === null ? 'HQ001 또는 BR001' : `${EMPLOYEE_PREFIX[type]}001`
}

// create: 모든 칸. edit: 사번은 읽기 전용, 비밀번호 칸 없음. edit-admin: ADMIN 본인이라 권한, 소속도 읽기 전용(이름, 직급만)
export type UserFormMode = 'create' | 'edit' | 'edit-admin'

// 칸끼리 엮인 검사(사번 접두어와 소속, 발급 방식과 비밀번호)는 칸 하나짜리 규칙으로 못 써서 superRefine으로 한꺼번에(창고 양식과 같음)
export function userFormSchema(mode: UserFormMode) {
    const password = newPasswordSchema('비밀번호를 입력해 주세요.')
    return z
        .object({
            employeeNumber: z.string(),
            name: z.string(),
            position: z.string(),
            tenancyCode: z.string(),
            role: z.enum(['HQ_MANAGER', 'HQ_STAFF', 'BRANCH_MANAGER', 'BRANCH_STAFF', '']),
            passwordIssueType: z.enum(['AUTO', 'MANUAL']),
            password: z.string(),
        })
        .superRefine((values, ctx) => {
            const issue = (path: keyof UserForm, message: string) => ctx.addIssue({ code: 'custom', path: [path], message })
            if (mode === 'create') {
                const employeeNumber = values.employeeNumber.trim()
                const type = tenancyTypeOf(values.tenancyCode)
                if (employeeNumber === '') issue('employeeNumber', '사번을 입력해 주세요.')
                else if (employeeNumber.length > EMPLOYEE_NUMBER_MAX) issue('employeeNumber', `사번은 ${EMPLOYEE_NUMBER_MAX}자 이하여야 합니다.`)
                else if (!EMPLOYEE_NUMBER_PATTERN.test(employeeNumber)) issue('employeeNumber', '사번은 HQ 또는 BR 뒤에 숫자 3자리 이상이어야 합니다.')
                else if (type !== null && !employeeNumber.startsWith(EMPLOYEE_PREFIX[type])) issue('employeeNumber', '사번 접두어가 소속과 맞지 않습니다.')
                // 직접 입력만 AU-02 새 비밀번호와 같은 규칙. 8~64자, 영문, 숫자 위반은 조건 상자가 알려 줌(PASSWORD_RULES_ERROR)
                if (values.passwordIssueType === 'MANUAL') {
                    const result = password.safeParse(values.password)
                    if (!result.success) issue('password', result.error.issues[0].message)
                }
            }
            const name = values.name.trim()
            if (name === '') issue('name', '이름을 입력해 주세요.')
            else if (name.length > NAME_MAX) issue('name', `이름은 ${NAME_MAX}자 이하여야 합니다.`)
            if (values.position.trim().length > POSITION_MAX) issue('position', `직급은 ${POSITION_MAX}자 이하여야 합니다.`)
            if (mode !== 'edit-admin') {
                if (values.tenancyCode === '') issue('tenancyCode', '소속을 선택해 주세요.')
                if (values.role === '') issue('role', '권한을 선택해 주세요.')
            }
        })
}

const optional = (value: string) => (value.trim() === '' ? null : value.trim())

// 추가 본문: 앞뒤 공백을 지우고 직급이 비면 null. 비밀번호는 직접 입력일 때만(자동이면 칸을 뺌, US-04 '생략 또는 null만 허용').
// 비밀번호는 공백도 글자라 그대로(AU-02와 같음)
export function toCreateBody(values: UserForm): CreateUserBody {
    return {
        employeeNumber: values.employeeNumber.trim(),
        name: values.name.trim(),
        position: optional(values.position),
        role: values.role as AssignableRole, // 스키마가 '' 를 막음
        tenancyCode: values.tenancyCode,
        passwordIssueType: values.passwordIssueType,
        ...(values.passwordIssueType === 'MANUAL' ? { password: values.password } : {}),
    }
}

// 수정 본문: 바뀐 칸만(version이 없어 다른 관리자가 고친 칸을 덮어쓰지 않게, 설계 1장). 직급을 지우면 position: null.
// 권한과 소속도 각각 바뀐 것만. 본사와 지점 사이를 옮기면 권한 선택지가 달라져 권한을 다시 골라야 하므로(정할 것 C1) 둘이 함께 감(US-05).
// 하나만 바꿨는데 둘 다 보내면 그사이 다른 관리자가 바꾼 소속을 처음 연 값으로 되돌리고, 비활성 지점 사용자는 권한만 바꿔도
// 소속 확인에 걸릴 수 있음(PR #105 리뷰, 백엔드 코드 대조 W8). ADMIN은 둘 다 읽기 전용이라 보내지 않음.
// 바뀐 게 없으면 null: 서버는 빈 수정을 400으로 거절해서 요청 없이 모달을 닫음(정할 것 D)
export function toUpdateBody(values: UserForm, saved: UserDetail): UpdateUserBody | null {
    const body: UpdateUserBody = {}
    const name = values.name.trim()
    if (name !== saved.name) body.name = name
    const position = optional(values.position)
    if (position !== saved.position) body.position = position
    if (saved.role !== 'ADMIN') {
        if (values.role !== saved.role) body.role = values.role as AssignableRole // 스키마가 '' 를 막음
        if (values.tenancyCode !== saved.tenancyCode) body.tenancyCode = values.tenancyCode
    }
    return Object.keys(body).length > 0 ? body : null
}
