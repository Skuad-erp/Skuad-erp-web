// WH-01 창고 추가, 수정 모달(520폭). 설계 docs/designs/wh-warehouses.md 2장.
// 공급사 모달(PO-05)과 같은 틀: 양식과 저장 요청을 모달이 같이 가짐(서버 400 details를 칸에 붙이려고), 열 때마다 key를 바꿔 새로 만듦(입력 버림),
// 수정은 모달을 열며 상세를 받아 한 번만 채움, 모달을 열어 두는 오류는 모달 안에(토스트가 dim 아래에 가려짐).
// 공급사와 다른 점: 코드와 유형은 수정 불가(D-09), 담당 본사 창고 칸(지점만), 수정은 version을 보내 409(동시 수정)가 날 수 있음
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

// 응답 없음, 503: 서버가 받았는지 모름. 추가를 다시 보내도 이미 됐으면 코드 중복 400이라 두 건이 되지 않고, 수정은 이미 됐으면 version이
// 올라 409(모달을 닫고 목록을 다시 받음)라 두 번 반영되지 않음. 그래서 결과 확인 잠금(CM-08) 없이 안내만 하고 목록을 다시 받음(훅)
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'

export function WarehouseFormModal({ open, target, onClose }: WarehouseFormModalProps) {
    const editCode = target.mode === 'edit' ? target.code : null
    const detail = useWarehouse(open ? editCode : null)
    // 양식을 채울 상세: 모달을 연 뒤 받아 온 값을 한 번만 잡아 둠(공급사 모달과 같은 조건, PR #96 리뷰). 저장은 이 값의 version으로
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
            const failure = failureOf(error) // 처리 요청 공통 나눔(features/order-recovery)
            if (failure === 'silent') return // 정지, 비밀번호 변경 필요: http 인터셉터가 다른 화면으로 옮김
            if (failure === 'unknown') {
                setFormError(UNKNOWN_OUTCOME)
                return
            }
            const refused = error as ApiError
            const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
            // 코드 중복(400 WAREHOUSE_CODE_DUPLICATED)은 아래 칸 오류보다 먼저: details가 { code: 코드 값 }이라(12/16 Inventory 코드
            // 확인) 칸 오류로 붙이면 코드 칸 아래에 문구 대신 코드 값이 뜸. 코드 칸 아래에 서버 문구(공급사 코드 중복과 같음)
            if (refused.code === 'WAREHOUSE_CODE_DUPLICATED') {
                form.setError('code', { type: 'server', message: refused.message })
                form.setFocus('code')
                return
            }
            // 그 밖의 400은 오류 코드와 상관없이 details를 칸 아래에(칸 검사 VALIDATION_ERROR, 길이 초과 등)
            if (refused.status === 400 && showFieldErrors(details)) return
            if (refused.status === 409 || refused.status === 404) {
                // 409: 그사이 다른 사람이 먼저 수정(version 충돌), 404: 창고가 없어짐. 이 모달로는 더 할 게 없어 닫고 서버 문구로 알림.
                // 목록은 훅이 다시 받고, 다시 열면 새 상세(version)로 채움(화면 명세 '수정 version 충돌 409: 재조회')
                onClose()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // 권한 없음 등: 모달을 열어 둔 채(입력을 잃지 않게)
        }
        // 결과는 mutateAsync의 약속으로 받음(공급사 모달과 같음). 토스트 코드는 서버 응답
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
                    {/* 처리 중에는 aria-disabled: 커서가 머물던 버튼이 잠겨도 커서가 body로 빠지지 않게(공급사 모달과 같음) */}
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
    saved: WarehouseDetail | null // 수정이면 모달을 연 순간의 상세, 추가면 null
    defaults: WarehouseForm
    codeRef: RefObject<HTMLInputElement | null>
    onSubmit: (values: WarehouseForm, form: UseFormReturn<WarehouseForm>) => void
}

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 처음부터 채움(reset 없이)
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
    // 수정: 모달이 이미 열린 뒤 이 칸들이 생겨 Modal의 initialFocusRef가 못 옮김. 코드는 읽기 전용이라 첫 입력 칸(창고명)으로 커서
    useEffect(() => {
        if (editing) setFocus('name')
    }, [editing, setFocus])
    const code = register('code')
    const fieldId = useId()

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            {/* 칸 순서는 명세 FR-WH-01(코드, 창고명, 유형, 담당 창고, 주소). 코드와 유형은 수정 불가(D-09)라 수정에서는 읽기 전용 칸으로
                보여만 줌 — 다른 코드나 유형이 필요하면 새 창고를 등록(FR-WH-03) */}
            {editing ? (
                <TextField label="창고 코드" readOnly {...code} />
            ) : (
                <TextField
                    label="창고 코드"
                    required
                    maxLength={20}
                    placeholder={codePlaceholderOf(type)}
                    hint="저장한 뒤에는 코드와 유형을 바꿀 수 없습니다."
                    error={errors.code?.message}
                    {...code}
                    ref={(el) => {
                        code.ref(el)
                        codeRef.current = el // 추가: 열 때 커서를 여기에(Modal initialFocusRef)
                    }}
                />
            )}
            <TextField label="창고명" required maxLength={50} error={errors.name?.message} {...register('name')} />
            {editing ? (
                <TextField label="유형" readOnly value={WAREHOUSE_TYPE_LABEL[saved.type]} />
            ) : (
                // 라디오 묶음이라 fieldset + legend(SO-05 긴급도와 같은 겉모양)
                <fieldset className="min-w-0">
                    <legend className="mb-1.5 text-caption-strong text-text-secondary">
                        유형<span className="text-danger" aria-hidden> *</span>
                    </legend>
                    <div className="flex gap-2">
                        {(['HQ', 'BRANCH'] as const).map((value) => (
                            // 진짜 라디오 입력을 숨기고 겉모양만 버튼 — ←→ 이동, 같은 이름 묶음을 브라우저가 해 줌
                            <label
                                key={value}
                                className={`flex h-10 w-24 cursor-pointer items-center justify-center rounded-md border bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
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
            <TextField label="주소" maxLength={200} error={errors.address?.message} {...register('address')} />
        </form>
    )
}

type SupplyFieldProps = {
    id: string
    saved: WarehouseDetail | null
    error: string | undefined
    control: Control<WarehouseForm>
}

// 담당 본사 창고(지점만, 필수). 후보는 활성 본사 창고(FR-WH-01, 03). 브라우저 기본 <select>(거절 모달 사유 칸과 같은 이유 —
// 필터 줄 Select는 '전체'가 있는 필터용). 수정하는 지점의 지금 담당 창고가 비활성이면(비활성 지점만 가능) 칸이 비어 보이지 않게
// 후보 끝에 '(비활성)'으로 넣음. 그대로 두고 저장하면 담당 창고를 보내지 않아(바뀐 칸만, toUpdateBody) 서버가 다시 검사하지 않음.
// 값을 RHF가 쥐는 제어 칸(Controller, PO-02 공급사 칸과 같음): 후보는 칸이 생긴 뒤에 오는데, register(비제어)는 칸이 붙을 때
// 값을 한 번만 넣어 맞는 줄이 없으면 브라우저가 첫 후보를 고른 것처럼 보임(저장은 원래 값으로 감, PR #98 리뷰).
// field를 바로 풀어 씀: field 객체째 두고 field.value를 읽으면 ref가 든 객체라 React 린트(react-hooks/refs)가 ref 읽기로 봄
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
    // 후보를 못 받았고 다시 받는 중도 아님 → [다시 시도]. 받아 둔 후보가 있으면(뒤에서 다시 받기만 실패) 고를 수 있어 안 보임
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
                    {/* 고르기 전 자리 — 다시 고를 수는 없게 disabled. 후보를 받는 중이면 그 안내 */}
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
            {/* 칸 오류와 따로: 후보를 못 받은 채 저장하면 '담당 본사 창고를 선택해 주세요'가 생기는데, 그때도 다시 받을 길이 있어야 함
                (칸이 잠겨 있어 모달을 닫는 것 말고는 길이 없음. 사용자 모달 PR #105 리뷰와 같은 문제) */}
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

// 상세를 못 받음. 창고는 지우는 API가 없고 코드도 못 바꿔 404는 드묾 — 다시 시도해도 같아서 버튼 없이 서버 문구
function DetailFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404)
        return <StateMessage tone="danger" title={error.message} description="목록을 새로 고친 뒤 다시 확인해 주세요." />
    return (
        <StateMessage
            tone="danger"
            title="창고 정보를 불러오지 못했습니다"
            description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
