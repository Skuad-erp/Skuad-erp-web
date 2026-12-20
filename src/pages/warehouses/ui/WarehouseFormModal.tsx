// WH-01 창고 추가, 수정 모달. 코드와 유형은 수정 불가, 수정은 version을 보내 409가 날 수 있음
// 모달을 열어 둔 채 보이는 오류는 모달 안에 씀(토스트는 dim 아래에 가려져서)
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useController, useForm, useWatch, type Control, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useActiveHqWarehouses, useCreateWarehouse, useUpdateWarehouse, useWarehouse, type WarehouseDetail } from '@/shared/api'
import { Button, Modal, StateMessage, TextField, useToast } from '@/shared/ui'
import {
    EMPTY_WAREHOUSE_FORM,
    WAREHOUSE_FORM_FIELDS,
    WAREHOUSE_TYPE_LABEL,
    codePlaceholderOf,
    toCreateBody,
    toUpdateBody,
    warehouseFormOf,
    warehouseFormSchema,
    type WarehouseForm,
} from '../model/warehouseForm'

export type WarehouseFormTarget = { mode: 'create' } | { mode: 'edit'; code: string }

type WarehouseFormModalProps = {
    open: boolean
    target: WarehouseFormTarget
    onClose: () => void
}

// 응답 없음, 503: 다시 보내도 추가는 코드 중복 400, 수정은 version 409라 두 번 반영되지 않아 CM-08 잠금 없이 안내만
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'

export function WarehouseFormModal({ open, target, onClose }: WarehouseFormModalProps) {
    const editCode = target.mode === 'edit' ? target.code : null
    const detail = useWarehouse(open ? editCode : null)
    // 모달을 연 뒤 받아 온 상세를 한 번만 잡아 둠. 저장은 이 값의 version으로
    const [opened, setOpened] = useState<WarehouseDetail | null>(null)
    if (opened === null && detail.data && detail.isFetchedAfterMount && !detail.isFetching && !detail.isError) setOpened(detail.data)

    const create = useCreateWarehouse()
    const update = useUpdateWarehouse()
    const showToast = useToast()
    const formId = useId()
    const codeRef = useRef<HTMLInputElement | null>(null)
    const [formError, setFormError] = useState<string | null>(null)
    const pending = create.isPending || update.isPending
    const close = () => !pending && onClose()
    const defaults = editCode === null ? EMPTY_WAREHOUSE_FORM : opened && warehouseFormOf(opened)

    const submit = (values: WarehouseForm, form: UseFormReturn<WarehouseForm>) => {
        setFormError(null)
        // 서버 문구를 칸 아래에, 첫 칸으로 커서. 붙인 칸이 있으면 true
        const showFieldErrors = (details: Record<string, unknown>) => {
            const fields = WAREHOUSE_FORM_FIELDS.filter((field) => typeof details[field] === 'string')
            fields.forEach((field) => form.setError(field, { type: 'server', message: details[field] as string }))
            if (fields.length > 0) form.setFocus(fields[0])
            return fields.length > 0
        }
        const onError = (error: unknown) => {
            const failure = failureOf(error)
            if (failure === 'silent') return // 정지, 비밀번호 변경 필요: 인터셉터가 화면을 옮김
            if (failure === 'unknown') {
                setFormError(UNKNOWN_OUTCOME)
                return
            }
            const refused = error as ApiError
            const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
            // 코드 중복은 칸 오류보다 먼저: details가 { code: 코드 값 }이라 그대로 붙이면 문구 대신 코드 값이 뜸
            if (refused.code === 'WAREHOUSE_CODE_DUPLICATED') {
                form.setError('code', { type: 'server', message: refused.message })
                form.setFocus('code')
                return
            }
            // 그 밖의 400은 오류 코드와 상관없이 details를 칸 아래에
            if (refused.status === 400 && showFieldErrors(details)) return
            if (refused.status === 409 || refused.status === 404) {
                // 409 동시 수정, 404 없어짐: 이 모달로는 할 게 없어 닫고 알림. 다시 열면 새 version으로 채움
                onClose()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // 권한 없음 등은 입력을 잃지 않게 모달을 열어 둠
        }
        // 그사이 사용자가 바뀌었으면 결과를 버림
        const session = sessionGeneration()
        const request =
            editCode === null || opened === null
                ? create.mutateAsync(toCreateBody(values)).then((created) => `${created.code} 창고를 추가했습니다.`)
                : update
                      .mutateAsync({ code: editCode, body: toUpdateBody(values, opened) })
                      .then((saved) => `${saved.code} 창고 정보를 저장했습니다.`)
        void request.then(
            (message) => {
                if (sessionGeneration() !== session) return
                onClose()
                showToast({ message })
            },
            (error: unknown) => {
                if (sessionGeneration() === session) onError(error)
            },
        )
    }

    return (
        <Modal
            open={open}
            onClose={close}
            title={editCode === null ? '창고 추가' : '창고 수정'}
            dismissible={!pending}
            initialFocusRef={codeRef}
            footer={
                <>
                    {/* disabled 대신 aria-disabled라 포커스가 버튼에 남음 */}
                    <Button variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                        취소
                    </Button>
                    {defaults && (
                        <Button type="submit" form={formId} pending={pending}>
                            {editCode === null ? '추가' : '저장'}
                        </Button>
                    )}
                </>
            }
        >
            {defaults ? (
                <>
                    <WarehouseFields
                        formId={formId}
                        saved={editCode === null ? null : opened}
                        defaults={defaults}
                        codeRef={codeRef}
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
                <p role="status" className="py-16 text-center text-body text-text-secondary">
                    불러오는 중…
                </p>
            )}
        </Modal>
    )
}

type WarehouseFieldsProps = {
    formId: string
    saved: WarehouseDetail | null // 수정이면 연 순간의 상세, 추가면 null
    defaults: WarehouseForm
    codeRef: RefObject<HTMLInputElement | null>
    onSubmit: (values: WarehouseForm, form: UseFormReturn<WarehouseForm>) => void
}

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 바로 채움
function WarehouseFields({ formId, saved, defaults, codeRef, onSubmit }: WarehouseFieldsProps) {
    const editing = saved !== null
    const form = useForm<WarehouseForm>({ defaultValues: defaults, resolver: zodResolver(warehouseFormSchema(editing)) })
    const {
        register,
        handleSubmit,
        setFocus,
        control,
        formState: { errors },
    } = form
    const type = useWatch({ control, name: 'type' })
    // 수정은 모달이 열린 뒤 칸이 생겨 initialFocusRef가 못 옮김. 창고명으로 커서
    useEffect(() => {
        if (editing) setFocus('name')
    }, [editing, setFocus])
    const code = register('code')
    const fieldId = useId()

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            {/* 코드와 유형은 수정 불가라 수정에서는 맨 위 한 줄에 반씩 모아 읽기 전용으로, 안내는 한 번만(12/21) */}
            {editing ? (
                <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-2 gap-4">
                        <TextField label="창고 코드" readOnly aria-describedby={`${fieldId}-fixed`} {...code} />
                        <TextField label="유형" readOnly aria-describedby={`${fieldId}-fixed`} value={WAREHOUSE_TYPE_LABEL[saved.type]} />
                    </div>
                    <p id={`${fieldId}-fixed`} className="text-caption text-text-hint">
                        창고 코드와 유형은 변경 불가
                    </p>
                </div>
            ) : (
                <TextField
                    label="창고 코드"
                    required
                    maxLength={20}
                    placeholder={codePlaceholderOf(type)}
                    hint="본사 WH-HQ-, 지점 WH-BR- 뒤에 숫자 3자리 이상. 저장 후 코드, 유형 변경 불가"
                    error={errors.code?.message}
                    // 서버가 대문자로 저장해 칸도 대문자로 보여 줌(부품 SKU 칸과 같음). 값은 검사와 본문에서 바꿈
                    style={{ textTransform: 'uppercase' }}
                    {...code}
                    ref={(el) => {
                        code.ref(el)
                        codeRef.current = el // 추가 모달을 열 때 커서를 여기에
                    }}
                />
            )}
            <TextField label="창고명" required maxLength={50} placeholder="예: 하남 미사지점" error={errors.name?.message} {...register('name')} />
            {!editing && (
                // 라디오 묶음이라 fieldset + legend
                <fieldset className="min-w-0">
                    <legend className="mb-1.5 text-caption-strong text-text-secondary">
                        유형<span className="text-danger" aria-hidden> *</span>
                    </legend>
                    {/* 두 칸이 칸 너비를 반씩 채움(왼쪽에 몰려 오른쪽이 비어 보이지 않게) */}
                    <div className="grid grid-cols-2 gap-2">
                        {(['HQ', 'BRANCH'] as const).map((value) => (
                            // 진짜 라디오를 숨기고 겉모양만 버튼(화살표 이동은 브라우저가 해 줌)
                            <label
                                key={value}
                                className={`flex h-10 cursor-pointer items-center justify-center rounded-md border bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
                                    errors.type ? 'border-danger' : 'border-border-input'
                                }`}
                            >
                                <input type="radio" value={value} {...register('type')} className="sr-only" />
                                {WAREHOUSE_TYPE_LABEL[value]}
                            </label>
                        ))}
                    </div>
                    {errors.type && <p className="mt-1.5 text-caption text-danger">{errors.type.message}</p>}
                </fieldset>
            )}
            {type === 'BRANCH' && (
                <SupplyField id={`${fieldId}-supply`} saved={saved} error={errors.supplyWarehouseCode?.message} control={control} />
            )}
            <TextField
                label="주소"
                maxLength={200}
                placeholder="예: 경기도 하남시 미사강변대로"
                error={errors.address?.message}
                {...register('address')}
            />
        </form>
    )
}

type SupplyFieldProps = {
    id: string
    saved: WarehouseDetail | null
    error: string | undefined
    control: Control<WarehouseForm>
}

// 담당 본사 창고(지점만). 지금 담당 창고가 비활성이면 칸이 비어 보이지 않게 후보 끝에 '(비활성)'으로 넣음
// 제어 칸으로 둠: register는 후보가 늦게 오면 브라우저가 첫 후보를 고른 것처럼 보여서
function SupplyField({ id, saved, error, control }: SupplyFieldProps) {
    const {
        field: { ref, name, value, onChange, onBlur },
    } = useController({ control, name: 'supplyWarehouseCode' })
    const hqs = useActiveHqWarehouses()
    const current = saved?.supplyWarehouse ?? null
    const options = (hqs.data ?? []).map((w) => ({ value: w.code, label: `${w.name} (${w.code})` }))
    if (current && hqs.data && !options.some((o) => o.value === current.code))
        options.push({ value: current.code, label: `${current.name} (${current.code}, 비활성)` })
    const messageId = `${id}-message`
    const loadId = `${id}-load`
    // 후보를 못 받았을 때만 [다시 시도]. 받아 둔 후보가 있으면 고를 수 있어 안 보임
    const loadFailed = hqs.isError && !hqs.isFetching && !hqs.data

    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-caption-strong text-text-secondary">
                담당 본사 창고<span className="text-danger" aria-hidden> *</span>
            </label>
            <div className="relative">
                <select
                    ref={ref}
                    id={id}
                    name={name}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    onBlur={onBlur}
                    aria-required
                    aria-invalid={error ? true : undefined}
                    aria-describedby={[error ? messageId : null, loadFailed ? loadId : null].filter(Boolean).join(' ') || undefined}
                    disabled={!hqs.data}
                    className={`h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body text-text outline-none disabled:cursor-default disabled:bg-surface-readonly ${
                        error ? 'border-danger' : 'border-border-input focus:border-primary'
                    }`}
                >
                    {/* 고르기 전 자리, 다시 고를 수는 없게 disabled */}
                    <option value="" disabled>
                        {hqs.data ? '본사 창고를 선택해 주세요' : hqs.isError ? '본사 창고 목록을 불러오지 못했습니다' : '불러오는 중…'}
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
                <p id={messageId} className="text-caption text-danger">
                    {error}
                </p>
            )}
            {/* 칸 오류와 따로 둠: 칸이 잠겨 있어 이것 말고는 후보를 다시 받을 길이 없음 */}
            {loadFailed && (
                <p id={loadId} className="text-caption text-danger">
                    본사 창고 목록을 불러오지 못했습니다.{' '}
                    <button type="button" onClick={() => void hqs.refetch()} className="cursor-pointer underline">
                        다시 시도
                    </button>
                </p>
            )}
        </div>
    )
}

// 상세를 못 받음. 404는 다시 시도해도 같아서 버튼 없이 서버 문구
function DetailFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404)
        return <StateMessage tone="danger" title={error.message} description="목록을 새로 고친 뒤 다시 확인해 주세요." />
    return (
        <StateMessage
            tone="danger"
            title="창고 정보를 불러오지 못했습니다"
            description="잠시 후 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
