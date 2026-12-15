// US-02 사용자 추가, US-04 정보 수정 모달(520폭). 설계 docs/designs/us-users.md 2장.
// 창고 모달(WH-01)과 같은 틀: 양식과 저장 요청을 모달이 같이 가짐(서버 400 details를 칸에 붙이려고), 열 때마다 key를 바꿔 새로 만듦,
// 수정은 모달을 열며 상세를 받아 한 번만 채움, 모달을 열어 두는 오류는 모달 안에(토스트가 dim 아래에 가려짐).
// 창고와 다른 점: 소속을 고르면 권한 선택지를 좁힘(C1), 비밀번호 발급 방식(자동이면 저장 뒤 임시 비밀번호 모달), 수정은 바뀐 칸만,
// version이 없어 409 없음, ADMIN 본인은 이름과 직급만
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useController, useForm, useWatch, type Control, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useCreateUser, useTenancies, useTenancyName, useUpdateUser, useUser, type UserDetail } from '@/shared/api'
import { PASSWORD_RULES_ERROR, ROLE_LABEL } from '@/shared/lib'
import { Button, Modal, Notice, PasswordRules, StateMessage, TextField, useToast } from '@/shared/ui'
import {
    EMPLOYEE_NUMBER_MAX,
    EMPTY_USER_FORM,
    NAME_MAX,
    POSITION_MAX,
    ROLES_BY_TENANCY,
    USER_FORM_FIELDS,
    employeeNumberPlaceholderOf,
    tenancyTypeOf,
    toCreateBody,
    toUpdateBody,
    userFormOf,
    userFormSchema,
    type UserForm,
} from '../model/userForm'
import { TemporaryPasswordModal } from './TemporaryPasswordModal'

export type UserFormTarget = { mode: 'create' } | { mode: 'edit'; employeeNumber: string }

type UserFormModalProps = {
    open: boolean
    target: UserFormTarget
    onClose: () => void
}

// 응답 없음, 503(소속 확인 503은 뺌): 서버가 받았는지 모름. 추가를 다시 보내도 이미 됐으면 사번 중복 400이라 두 명이 되지 않고,
// 수정은 같은 값을 다시 보낼 뿐이라 결과 확인 잠금(CM-08) 없이 안내만 하고 목록을 다시 받음(훅, 창고와 같은 판단).
// 자동 발급 추가가 실제로 됐다면 임시 비밀번호는 잃은 것이라 초기화로 다시 받는 길을 적음(US-08)
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'
const UNKNOWN_OUTCOME_AUTO =
    '저장 결과를 확인하지 못했습니다. 목록에서 확인해 주세요. 이미 추가됐다면 임시 비밀번호는 비밀번호 초기화로 다시 발급해 주세요.'

// 칸에 붙일 수 있는 서버 거절(설계 2장 오류). 사번 중복은 추가에만 있음
const FIELD_OF_CODE: Partial<Record<string, 'employeeNumber' | 'tenancyCode'>> = {
    USER_EMPLOYEE_NUMBER_DUPLICATED: 'employeeNumber',
    USER_ROLE_TENANCY_MISMATCH: 'tenancyCode',
    USER_TENANCY_INVALID: 'tenancyCode', // 소속 목록은 훅이 다시 받음(그새 지점이 비활성이 됐을 수 있음)
}

type IssuedPassword = { open: boolean; target: string; temporaryPassword: string }
const NOT_ISSUED: IssuedPassword = { open: false, target: '', temporaryPassword: '' }

export function UserFormModal({ open, target, onClose }: UserFormModalProps) {
    const editNumber = target.mode === 'edit' ? target.employeeNumber : null
    const detail = useUser(open ? editNumber : null)
    // 양식을 채울 상세: 모달을 연 뒤 받아 온 값을 한 번만 잡아 둠(창고 모달과 같은 조건). 바뀐 칸은 이 값과 비교
    const [opened, setOpened] = useState<UserDetail | null>(null)
    if (opened === null && detail.data && detail.isFetchedAfterMount && !detail.isFetching && !detail.isError) setOpened(detail.data)

    const create = useCreateUser()
    const update = useUpdateUser()
    const showToast = useToast()
    const formId = useId()
    const firstRef = useRef<HTMLInputElement | null>(null)
    const [formError, setFormError] = useState<string | null>(null)
    // 자동 발급 추가의 임시 비밀번호: 이 상태 하나에만(초기화와 같은 규칙, 설계 2장)
    const [issued, setIssued] = useState<IssuedPassword>(NOT_ISSUED)
    const pending = create.isPending || update.isPending
    // 닫을 때 처리 기록도 지움: 모달은 닫혀도 남아 있어(커서 복귀) 관찰자가 있는 동안은 gcTime 0이어도 MutationCache에 남음.
    // 직접 입력 비밀번호(추가 요청의 variables)가 거기 남지 않게
    const finish = () => {
        create.reset()
        update.reset()
        onClose()
    }
    const close = () => !pending && finish()
    const defaults = editNumber === null ? EMPTY_USER_FORM : opened && userFormOf(opened)

    const submit = (values: UserForm, form: UseFormReturn<UserForm>) => {
        setFormError(null)
        const creating = editNumber === null || opened === null
        // 서버 문구를 칸 아래에, 첫 칸으로 커서. 붙인 칸이 있으면 true
        const showFieldErrors = (details: Record<string, unknown>) => {
            const fields = USER_FORM_FIELDS.filter((field) => typeof details[field] === 'string')
            fields.forEach((field) => form.setError(field, { type: 'server', message: details[field] as string }))
            if (fields.length > 0) form.setFocus(fields[0])
            return fields.length > 0
        }
        const onError = (error: unknown) => {
            // 소속 확인 503은 명세상 '반영 안 됨'이 확실(US-04, 05): 입력을 둔 채 서버 문구, 다시 저장하면 됨
            if (error instanceof ApiError && error.code === 'USER_TENANCY_SERVICE_UNAVAILABLE') {
                setFormError(error.message)
                return
            }
            const failure = failureOf(error) // 처리 요청 공통 나눔(features/order-recovery)
            if (failure === 'silent') return // 정지, 비밀번호 변경 필요: http 인터셉터가 다른 화면으로 옮김
            if (failure === 'unknown') {
                setFormError(creating && values.passwordIssueType === 'AUTO' ? UNKNOWN_OUTCOME_AUTO : UNKNOWN_OUTCOME)
                return
            }
            const refused = error as ApiError
            const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
            // 400 VALIDATION_ERROR는 details를 칸 아래에(비밀번호는 details.password, 화면 명세 US-02)
            if (refused.status === 400 && showFieldErrors(details)) return
            // 사번 중복, 권한과 소속 불일치, 소속 무효는 details 없이 오므로 맞는 칸 아래에 서버 문구
            const field = FIELD_OF_CODE[refused.code]
            if (field && (field !== 'employeeNumber' || creating)) {
                form.setError(field, { type: 'server', message: refused.message })
                form.setFocus(field)
                return
            }
            if (refused.status === 404) {
                // 그 사용자가 없어짐: 이 모달로는 더 할 게 없어 닫고 서버 문구로 알림(목록은 훅이 다시 받음, 창고와 같음)
                finish()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // ADMIN 보호, 빈 수정 등: 모달을 열어 둔 채(입력을 잃지 않게)
        }
        const session = sessionGeneration()
        const fail = (error: unknown) => {
            if (sessionGeneration() === session) onError(error)
        }

        if (creating) {
            const body = toCreateBody(values)
            void create.mutateAsync(body).then((created) => {
                if (sessionGeneration() !== session) return
                const target = `${created.employeeNumber} ${body.name}`
                // 자동 발급이면 임시 비밀번호 모달이 알림(토스트는 dim 아래에 가려짐). 값을 상태로 옮긴 뒤 finish의 reset으로 캐시에서 지움
                if (created.temporaryPassword !== null) setIssued({ open: true, target, temporaryPassword: created.temporaryPassword })
                else showToast({ message: `${target} 사용자를 추가했습니다.` })
                finish()
            }, fail)
            return
        }
        const body = toUpdateBody(values, opened)
        if (body === null) {
            finish() // 바뀐 게 없음: 요청 없이 닫음(정할 것 D)
            return
        }
        void update.mutateAsync({ employeeNumber: opened.employeeNumber, body }).then((saved) => {
            if (sessionGeneration() !== session) return
            finish()
            // 권한이나 소속이 실제로 바뀌면 서버가 그 사용자의 세션을 모두 지움(US-05) → 다시 로그인 안내
            const relogin = body.role !== undefined || body.tenancyCode !== undefined ? ' 이 사용자는 다시 로그인해야 합니다.' : ''
            showToast({ message: `${saved.employeeNumber} ${saved.name} 정보를 저장했습니다.${relogin}` })
        }, fail)
    }

    return (
        <>
            <Modal
                open={open}
                onClose={close}
                title={editNumber === null ? '사용자 추가' : '정보 수정'}
                dismissible={!pending}
                initialFocusRef={firstRef}
                footer={
                    <>
                        {/* 처리 중에는 aria-disabled: 커서가 머물던 버튼이 잠겨도 커서가 body로 빠지지 않게(창고 모달과 같음) */}
                        <Button variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                            취소
                        </Button>
                        {defaults && (
                            <Button type="submit" form={formId} pending={pending}>
                                {editNumber === null ? '추가' : '저장'}
                            </Button>
                        )}
                    </>
                }
            >
                {/* 칸은 열려 있는 동안만: 닫으면 양식 상태(직접 입력 비밀번호 포함)가 함께 사라짐 */}
                {open && defaults ? (
                    <>
                        <UserFields
                            formId={formId}
                            saved={editNumber === null ? null : opened}
                            defaults={defaults}
                            firstRef={firstRef}
                            onSubmit={submit}
                        />
                        {formError && (
                            <p role="alert" className="mt-4 text-caption text-danger">
                                {formError}
                            </p>
                        )}
                    </>
                ) : detail.isError && !detail.isFetching ? (
                    <DetailFailed error={detail.error} onRetry={() => void detail.refetch()} />
                ) : (
                    open && (
                        <p role="status" className="py-16 text-center text-body text-text-secondary">
                            불러오는 중…
                        </p>
                    )
                )}
            </Modal>
            <TemporaryPasswordModal
                open={issued.open}
                target={issued.target}
                temporaryPassword={issued.temporaryPassword}
                note="사용자를 추가했습니다."
                onClose={() => setIssued(NOT_ISSUED)}
            />
        </>
    )
}

type UserFieldsProps = {
    formId: string
    saved: UserDetail | null // 수정이면 모달을 연 순간의 상세, 추가면 null
    defaults: UserForm
    firstRef: RefObject<HTMLInputElement | null>
    onSubmit: (values: UserForm, form: UseFormReturn<UserForm>) => void
}

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 처음부터 채움(reset 없이)
function UserFields({ formId, saved, defaults, firstRef, onSubmit }: UserFieldsProps) {
    const mode = saved === null ? 'create' : saved.role === 'ADMIN' ? 'edit-admin' : 'edit'
    const form = useForm<UserForm>({ defaultValues: defaults, resolver: zodResolver(userFormSchema(mode)) })
    const {
        register,
        handleSubmit,
        setFocus,
        setValue,
        control,
        formState: { errors, isSubmitted },
    } = form
    const [tenancyCode, role, passwordIssueType, password] = useWatch({ control, name: ['tenancyCode', 'role', 'passwordIssueType', 'password'] })
    // 수정: 모달이 이미 열린 뒤 이 칸들이 생겨 Modal의 initialFocusRef가 못 옮김. 사번은 읽기 전용이라 첫 입력 칸(이름)으로 커서
    useEffect(() => {
        if (mode !== 'create') setFocus('name')
    }, [mode, setFocus])
    const employeeNumber = register('employeeNumber')
    // 직접 입력에서 자동으로 바꾸면 적던 비밀번호를 비움(보내지 않지만 양식에 남기지 않게)
    const issueType = register('passwordIssueType', { onChange: (e) => e.target.value === 'AUTO' && setValue('password', '') })
    const rulesId = useId()
    // 8~64자, 영문, 숫자 위반은 칸 아래 문구 대신 조건 상자가 알려 줌(AU-02와 같음)
    const rulesFailed = errors.password?.message === PASSWORD_RULES_ERROR
    // 권한, 소속이 처음 값과 다르면 저장 전에 다시 로그인 안내(화면 명세 US-04)
    const relogin = mode === 'edit' && saved !== null && (role !== saved.role || tenancyCode !== saved.tenancyCode)

    // 소속 종류가 바뀌면 권한을 비움(정할 것 C1). 같은 종류 안에서 지점만 바꾸면 권한은 그대로
    const pickTenancy = (next: string) => {
        if (tenancyTypeOf(next) !== tenancyTypeOf(tenancyCode)) setValue('role', '', { shouldValidate: isSubmitted })
    }
    const tenancyType = tenancyTypeOf(tenancyCode)
    const roleOptions = tenancyType === null ? [] : ROLES_BY_TENANCY[tenancyType].map((value) => ({ value, label: ROLE_LABEL[value] }))

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            {mode === 'create' ? (
                <TextField
                    label="사번"
                    required
                    maxLength={EMPLOYEE_NUMBER_MAX}
                    placeholder={employeeNumberPlaceholderOf(tenancyCode)}
                    hint="본사는 HQ, 지점은 BR 뒤에 숫자 3자리 이상. 저장한 뒤에는 바꿀 수 없습니다."
                    error={errors.employeeNumber?.message}
                    {...employeeNumber}
                    ref={(el) => {
                        employeeNumber.ref(el)
                        firstRef.current = el // 추가: 열 때 커서를 여기에(Modal initialFocusRef)
                    }}
                />
            ) : (
                <TextField label="사번" readOnly {...employeeNumber} />
            )}
            <div className="grid grid-cols-2 gap-3">
                <TextField label="이름" required maxLength={NAME_MAX} error={errors.name?.message} {...register('name')} />
                <TextField label="직급" maxLength={POSITION_MAX} error={errors.position?.message} {...register('position')} />
            </div>
            {mode === 'edit-admin' && saved !== null ? (
                // ADMIN 본인: 권한과 소속은 글자로만(화면 명세 US-04 '권한 칸 읽기 전용', 서버도 USER_ADMIN_PROTECTED)
                <AdminTenancyRole tenancyCode={saved.tenancyCode} />
            ) : (
                <div className="grid grid-cols-2 gap-3">
                    <TenancyField control={control} saved={saved} error={errors.tenancyCode?.message} onPick={pickTenancy} />
                    <SelectField
                        control={control}
                        name="role"
                        label="권한"
                        options={roleOptions}
                        placeholder={tenancyType === null ? '소속을 먼저 선택해 주세요' : '권한을 선택해 주세요'}
                        disabled={tenancyType === null}
                        error={errors.role?.message}
                    />
                </div>
            )}
            {mode === 'create' && (
                <>
                    {/* 라디오 묶음이라 fieldset + legend(창고 유형과 같은 겉모양) */}
                    <fieldset className="min-w-0">
                        <legend className="mb-1.5 text-caption-strong text-text-secondary">
                            비밀번호 발급<span className="text-danger" aria-hidden> *</span>
                        </legend>
                        <div className="flex gap-2">
                            {(
                                [
                                    ['AUTO', '자동 발급'],
                                    ['MANUAL', '직접 입력'],
                                ] as const
                            ).map(([value, label]) => (
                                // 진짜 라디오 입력을 숨기고 겉모양만 버튼 — ←→ 이동, 같은 이름 묶음을 브라우저가 해 줌
                                <label
                                    key={value}
                                    className="flex h-10 w-28 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary"
                                >
                                    <input type="radio" value={value} {...issueType} className="sr-only" />
                                    {label}
                                </label>
                            ))}
                        </div>
                    </fieldset>
                    {passwordIssueType === 'MANUAL' ? (
                        <>
                            <TextField
                                label="비밀번호"
                                required
                                type="password"
                                autoComplete="new-password"
                                error={rulesFailed ? undefined : errors.password?.message}
                                invalid={rulesFailed}
                                aria-describedby={rulesId}
                                {...register('password')}
                            />
                            <PasswordRules id={rulesId} password={password} submitted={isSubmitted} />
                        </>
                    ) : (
                        <p className="-mt-2 text-caption text-text-secondary">추가하면 임시 비밀번호를 한 번 보여 줍니다.</p>
                    )}
                </>
            )}
            {relogin && (
                <Notice tone="warning" title="해당 사용자는 다시 로그인해야 합니다">
                    권한이나 소속이 바뀌면 그 사용자의 로그인이 모두 끊깁니다.
                </Notice>
            )}
        </form>
    )
}

// ADMIN 본인의 소속과 권한(읽기 전용 칸). 소속은 코드로 오므로 이름으로
function AdminTenancyRole({ tenancyCode }: { tenancyCode: string }) {
    const tenancyName = useTenancyName(tenancyCode)
    return (
        <div className="flex flex-col gap-1.5">
            <div className="grid grid-cols-2 gap-3">
                <TextField label="소속" readOnly value={tenancyName} />
                <TextField label="권한" readOnly value={ROLE_LABEL.ADMIN} />
            </div>
            <p className="text-caption text-text-secondary">관리자 계정의 소속과 권한은 바꿀 수 없습니다.</p>
        </div>
    )
}

type TenancyFieldProps = {
    control: Control<UserForm>
    saved: UserDetail | null
    error: string | undefined
    onPick: (tenancyCode: string) => void
}

// 소속: 본사와 활성 지점(화면 명세 US-02, 04). 수정하는 사용자가 비활성 지점 소속이면 칸이 비어 보이지 않게 끝에 '(비활성)'으로 넣음
// (창고 담당 창고 칸과 같음). 그대로 두면 바뀐 칸이 아니라 보내지 않음
function TenancyField({ control, saved, error, onPick }: TenancyFieldProps) {
    const tenancies = useTenancies({ includeInactive: false })
    const savedName = useTenancyName(saved?.tenancyCode ?? '')
    const options = (tenancies.data ?? []).map((t) => ({ value: t.code, label: t.type === 'HQ' ? t.name : `${t.name} (${t.code})` }))
    if (saved && tenancies.data && !options.some((o) => o.value === saved.tenancyCode))
        options.push({ value: saved.tenancyCode, label: `${savedName} (${saved.tenancyCode}, 비활성)` })
    return (
        <SelectField
            control={control}
            name="tenancyCode"
            label="소속"
            options={options}
            placeholder={tenancies.data ? '소속을 선택해 주세요' : tenancies.isError ? '소속 목록을 불러오지 못했습니다' : '불러오는 중…'}
            disabled={!tenancies.data}
            error={error}
            loadFailed={tenancies.isError && !tenancies.isFetching && !tenancies.data ? () => void tenancies.refetch() : undefined}
            onPick={onPick}
        />
    )
}

type SelectFieldProps = {
    control: Control<UserForm>
    name: 'tenancyCode' | 'role'
    label: string
    options: { value: string; label: string }[]
    placeholder: string // 고르기 전 자리(다시 고를 수는 없게 disabled)
    disabled: boolean
    error: string | undefined
    loadFailed?: () => void // 선택지를 못 받았으면 다시 시도
    onPick?: (value: string) => void
}

// 양식 안 고르기 칸: 브라우저 기본 <select>(필터 줄 Select는 '전체'가 있는 필터용, 창고 담당 창고 칸과 같은 이유).
// 값을 RHF가 쥐는 제어 칸(Controller): 선택지가 칸이 생긴 뒤에 와도 저장된 값이 맞는 줄을 가리킴(창고 PR #98 리뷰와 같음).
// field를 바로 풀어 씀(field.value를 읽으면 React 린트가 ref 읽기로 봄, 창고와 같음)
function SelectField({ control, name, label, options, placeholder, disabled, error, loadFailed, onPick }: SelectFieldProps) {
    const {
        field: { ref, name: fieldName, value, onChange, onBlur },
    } = useController({ control, name })
    const id = useId()
    const errorId = `${id}-error`
    const loadId = `${id}-load`
    return (
        <div className="flex min-w-0 flex-col gap-1.5">
            <label htmlFor={id} className="text-caption-strong text-text-secondary">
                {label}
                <span className="text-danger" aria-hidden>
                    {' '}
                    *
                </span>
            </label>
            <div className="relative">
                <select
                    ref={ref}
                    id={id}
                    name={fieldName}
                    value={value}
                    onChange={(e) => {
                        onChange(e.target.value)
                        onPick?.(e.target.value)
                    }}
                    onBlur={onBlur}
                    aria-required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={[error && errorId, loadFailed && loadId].filter(Boolean).join(' ') || undefined}
                    disabled={disabled}
                    className={`h-10 w-full cursor-pointer appearance-none truncate rounded-md border bg-white pr-9 pl-3.5 text-body text-text outline-none disabled:cursor-default disabled:bg-surface-readonly ${
                        error ? 'border-danger' : 'border-border-input focus:border-primary'
                    }`}
                >
                    <option value="" disabled>
                        {placeholder}
                    </option>
                    {options.map((option) => (
                        <option key={option.value} value={option.value}>
                            {option.label}
                        </option>
                    ))}
                </select>
                <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
            </div>
            {error && (
                <p id={errorId} className="text-caption text-danger">
                    {error}
                </p>
            )}
            {/* 칸 오류와 따로: 목록을 못 받은 채 저장하면 '소속을 선택해 주세요'가 생기는데, 그때도 다시 받을 길이 있어야 함
                (칸이 잠겨 있어 모달을 닫는 것 말고는 길이 없음, PR #105 리뷰. 재고 조정 모달 PR #99 리뷰와 같음) */}
            {loadFailed && (
                <p id={loadId} className="text-caption text-danger">
                    목록을 불러오지 못했습니다.{' '}
                    <button type="button" onClick={loadFailed} className="cursor-pointer underline">
                        다시 시도
                    </button>
                </p>
            )}
        </div>
    )
}

// 수정할 상세를 못 받음. 404면 다시 시도해도 같아서 버튼 없이 서버 문구(창고 모달과 같음)
function DetailFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404)
        return <StateMessage tone="danger" title={error.message} description="목록을 새로 고친 뒤 다시 확인해 주세요." />
    return (
        <StateMessage
            tone="danger"
            title="사용자 정보를 불러오지 못했습니다"
            description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
