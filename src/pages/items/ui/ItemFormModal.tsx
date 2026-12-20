// IM-02 부품 추가, 수정 모달. 수정 409는 닫지 않고 최신 값으로 다시 채움
// 비활성 부품도 재활성 없이 수정하고 상태는 그대로(FR-IT-05, 12/20)
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useController, useForm, useWatch, type Control, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, ITEM_UNITS, useCreateItem, useItem, useItemCategories, useUpdateItem, type ItemDetail } from '@/shared/api'
import { Button, Modal, StateMessage, TextField, useToast } from '@/shared/ui'
import {
    EMPTY_ITEM_FORM,
    ITEM_CATEGORY_MAX,
    ITEM_DESCRIPTION_MAX,
    ITEM_FORM_FIELDS,
    ITEM_NAME_MAX,
    ITEM_SKU_MAX,
    itemFormOf,
    itemFormSchema,
    toCreateBody,
    toUpdateBody,
    type ItemForm,
} from '../model/itemForm'

export type ItemFormTarget = { mode: 'create' } | { mode: 'edit'; sku: string }

type ItemFormModalProps = {
    open: boolean
    target: ItemFormTarget
    onClose: () => void
}

// 결과를 모를 때. 다시 보내도 SKU 중복이나 version 409로 막혀 두 번 반영되지 않아 잠금 없이 안내만
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'
// 409 서버 문구 아래에 붙임(화면이 이미 다시 채웠으므로)
const REFILLED = '최신 정보로 다시 채웠습니다. 바뀐 값을 확인한 뒤 다시 저장해 주세요.'

export function ItemFormModal({ open, target, onClose }: ItemFormModalProps) {
    const editSku = target.mode === 'edit' ? target.sku : null
    const detail = useItem(open ? editSku : null)
    // 모달을 연 뒤 받은 상세를 한 번만 잡아 둠(저장은 이 version으로). 409 뒤에는 낡은 version을 기억해 두고
    // version이 다른 상세가 오면 그걸로 다시 채움
    const [opened, setOpened] = useState<ItemDetail | null>(null)
    const [outdatedVersion, setOutdatedVersion] = useState<number | null>(null)
    if (opened === null && detail.data && detail.isFetchedAfterMount && !detail.isFetching && !detail.isError && detail.data.version !== outdatedVersion)
        setOpened(detail.data)

    const create = useCreateItem()
    const update = useUpdateItem()
    const showToast = useToast()
    const formId = useId()
    const skuRef = useRef<HTMLInputElement | null>(null)
    const [formError, setFormError] = useState<string | null>(null)
    const [conflict, setConflict] = useState<string | null>(null) // 409 서버 문구(다시 채운 뒤에도 다음 저장까지 남김)
    const pending = create.isPending || update.isPending
    const close = () => !pending && onClose()
    const defaults = editSku === null ? EMPTY_ITEM_FORM : opened && itemFormOf(opened)

    const submit = (values: ItemForm, form: UseFormReturn<ItemForm>) => {
        setFormError(null)
        setConflict(null)
        // 서버 문구를 칸 아래에, 첫 칸으로 커서. 붙인 칸이 있으면 true
        const showFieldErrors = (details: Record<string, unknown>) => {
            const fields = ITEM_FORM_FIELDS.filter((field) => typeof details[field] === 'string')
            fields.forEach((field) => form.setError(field, { type: 'server', message: details[field] as string }))
            if (fields.length > 0) form.setFocus(fields[0])
            return fields.length > 0
        }
        const onError = (error: unknown) => {
            const failure = failureOf(error)
            if (failure === 'silent') return // 정지, 비밀번호 변경 필요: http 인터셉터가 다른 화면으로 옮김
            if (failure === 'unknown') {
                setFormError(UNKNOWN_OUTCOME)
                return
            }
            const refused = error as ApiError
            const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
            // SKU 중복은 details가 없어 코드로 골라 SKU 칸 아래에 서버 문구
            if (refused.code === 'ITEM_SKU_DUPLICATED') {
                form.setError('sku', { type: 'server', message: refused.message })
                form.setFocus('sku')
                return
            }
            // 그 밖의 400은 details를 칸 아래에. 칸이 없는 400은 모달 안 문구
            if (refused.status === 400 && showFieldErrors(details)) return
            if (refused.status === 409 && opened !== null) {
                // version 충돌: 입력을 버리고 최신 값으로 다시 채움(다른 사람의 수정을 덮어쓰지 않게). 상세는 저장 훅이 다시 받음
                setOutdatedVersion(opened.version)
                setOpened(null)
                setConflict(refused.message)
                return
            }
            if (refused.status === 404) {
                // 부품이 없어짐(드묾): 닫고 서버 문구로 알림
                onClose()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // 권한 없음, 형식 오류 등: 모달을 열어 둔 채(입력을 잃지 않게)
        }
        // 토스트 SKU는 서버 응답의 값(대문자로 바뀐 값)
        const session = sessionGeneration()
        const request =
            editSku === null || opened === null
                ? create.mutateAsync(toCreateBody(values)).then((created) => `${created.sku} 부품을 추가했습니다.`)
                : update.mutateAsync({ sku: editSku, body: toUpdateBody(values, opened) }).then((saved) => `${saved.sku} 부품 정보를 저장했습니다.`)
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
            title={editSku === null ? '부품 추가' : '부품 수정'}
            dismissible={!pending}
            initialFocusRef={skuRef}
            footer={
                <>
                    {/* 처리 중에는 aria-disabled: 커서가 body로 빠지지 않게 */}
                    <Button variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                        취소
                    </Button>
                    {defaults && (
                        <Button type="submit" form={formId} pending={pending}>
                            {editSku === null ? '추가' : '저장'}
                        </Button>
                    )}
                </>
            }
        >
            {conflict && (
                <div role="alert" className="mb-4 rounded-md border border-warning px-4 py-3">
                    <p className="text-body-strong text-warning">{conflict}</p>
                    {/* 다시 채운 뒤에만 */}
                    {defaults && <p className="mt-1 text-caption text-text-secondary">{REFILLED}</p>}
                </div>
            )}
            {defaults ? (
                <>
                    <ItemFields formId={formId} saved={editSku === null ? null : opened} defaults={defaults} skuRef={skuRef} onSubmit={submit} />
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

type ItemFieldsProps = {
    formId: string
    saved: ItemDetail | null // 수정이면 연 상세(409 뒤면 다시 받은 것), 추가면 null
    defaults: ItemForm
    skuRef: RefObject<HTMLInputElement | null>
    onSubmit: (values: ItemForm, form: UseFormReturn<ItemForm>) => void
}

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 처음부터 채움(reset 없이). 409 뒤 다시 채울 때도 새로 생김
function ItemFields({ formId, saved, defaults, skuRef, onSubmit }: ItemFieldsProps) {
    const editing = saved !== null
    const form = useForm<ItemForm>({ defaultValues: defaults, resolver: zodResolver(itemFormSchema(editing)) })
    const {
        register,
        handleSubmit,
        setFocus,
        control,
        formState: { errors },
    } = form
    // 수정은 칸이 모달보다 늦게 생겨 initialFocusRef가 못 옮김. 부품명 칸으로 커서
    useEffect(() => {
        if (editing) setFocus('name')
    }, [editing, setFocus])
    const sku = register('sku')
    const fieldId = useId()

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            {/* SKU와 단위는 바꿀 수 없어 수정에서는 맨 위 한 줄에 반씩 모아 읽기 전용으로, 안내는 한 번만(12/21) */}
            {editing ? (
                <div className="flex flex-col gap-1.5">
                    <div className="grid grid-cols-2 gap-4">
                        <TextField label="SKU" readOnly aria-describedby={`${fieldId}-fixed`} {...sku} />
                        <TextField label="단위" readOnly aria-describedby={`${fieldId}-fixed`} value={saved.unit} />
                    </div>
                    <p id={`${fieldId}-fixed`} className="text-caption text-text-hint">
                        SKU와 단위는 변경 불가
                    </p>
                </div>
            ) : (
                <TextField
                    label="SKU"
                    required
                    maxLength={ITEM_SKU_MAX}
                    placeholder="예: BRK-HOS-FR-000"
                    // 칸이 입력하는 대로 대문자로 보여 줘서 라벨 대신 안내에 한 번만 적음(12/20)
                    hint="영문, 숫자, 하이픈 입력(소문자도 대문자로 저장). 저장 후 SKU, 단위 변경 불가"
                    error={errors.sku?.message}
                    // 대문자로 보이게만 함. 값을 바꾸면 커서 위치를 따로 챙겨야 해서 검사와 본문에서 바꿈
                    style={{ textTransform: 'uppercase' }}
                    {...sku}
                    ref={(el) => {
                        sku.ref(el)
                        skuRef.current = el // 추가: 열 때 커서를 여기에(Modal initialFocusRef)
                    }}
                />
            )}
            <TextField
                label="부품명"
                required
                maxLength={ITEM_NAME_MAX}
                placeholder="예: 브레이크 호스 (전륜)"
                error={errors.name?.message}
                {...register('name')}
            />
            <CategoryField id={`${fieldId}-category`} error={errors.category?.message} control={control} />
            {!editing && (
                // 라디오 묶음이라 fieldset + legend
                <fieldset className="min-w-0">
                    <legend className="mb-1.5 text-caption-strong text-text-secondary">
                        단위<span className="text-danger" aria-hidden> *</span>
                    </legend>
                    {/* 네 칸이 칸 너비를 나눠 채움(창고 유형 칸과 같음) */}
                    <div className="grid grid-cols-4 gap-2">
                        {ITEM_UNITS.map((unit) => (
                            // 진짜 라디오를 숨기고 겉모양만 버튼(화살표 이동은 브라우저가 해 줌)
                            <label
                                key={unit}
                                className={`flex h-10 cursor-pointer items-center justify-center rounded-md border bg-white text-body text-text has-checked:border-primary has-checked:bg-nav-selected has-checked:text-body-strong has-checked:text-primary has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary ${
                                    errors.unit ? 'border-danger' : 'border-border-input'
                                }`}
                            >
                                <input type="radio" value={unit} {...register('unit')} className="sr-only" />
                                {unit}
                            </label>
                        ))}
                    </div>
                    {errors.unit && <p className="mt-1.5 text-caption text-danger">{errors.unit.message}</p>}
                </fieldset>
            )}
            <div className="grid grid-cols-2 gap-4">
                <NumberField control={control} name="unitPrice" label="단가 (원)" placeholder="예: 25000" />
                <NumberField control={control} name="defaultSafetyStock" label="기본 안전재고" placeholder="예: 10" />
            </div>
            <DescriptionField id={`${fieldId}-description`} error={errors.description?.message} control={control} register={register} />
        </form>
    )
}

// '새 분류 입력' 줄의 값. 서버가 앞뒤 공백을 지워 실제 분류가 될 수 없음
const NEW_CATEGORY = ' '

type CategoryFieldProps = {
    id: string
    error: string | undefined
    control: Control<ItemForm>
}

// 분류: 목록에서 고르거나 맨 끝 '새 분류 입력'으로 글자 칸. 새 분류를 눈에 띄게 나눠 오타 분류를 줄임
// 목록을 못 받으면 글자 칸. 제어 칸이라 두 모양을 오가도 값이 하나로 유지됨
function CategoryField({ id, error, control }: CategoryFieldProps) {
    const {
        field: { ref, name, value, onChange, onBlur },
    } = useController({ control, name: 'category' })
    const categories = useItemCategories()
    const list = categories.data
    const [typing, setTyping] = useState(false) // '새 분류 입력'을 고름
    const [switched, setSwitched] = useState(false) // 사용자가 모양을 바꿈: 새로 생긴 칸에 커서(autoFocus는 생길 때만 움직임)
    const loadFailed = categories.isError && !categories.isFetching && !list
    // 글자 칸인 때: 새 분류를 고름, 목록을 못 받음, 값이 목록에 없음(고른 값처럼 보이지 않게)
    const asText = typing || loadFailed || (list !== undefined && value !== '' && !list.includes(value))
    // 목록을 받는 중이면 지금 값(수정)만 후보로 둬 칸이 비어 보이지 않게
    const options = list ?? (value !== '' ? [value] : [])
    const messageId = `${id}-message`
    const loadId = `${id}-load`
    const describedBy = [error ? messageId : null, loadFailed ? loadId : null].filter(Boolean).join(' ') || undefined
    const border = error ? 'border-danger' : 'border-border-input focus:border-primary'

    // [목록에서 고르기]: 친 값이 목록에 있으면 그 값을 고른 것으로, 없으면 고르기 전으로
    const backToList = () => {
        const trimmed = value.trim()
        setTyping(false)
        setSwitched(true)
        onChange(list?.includes(trimmed) ? trimmed : '')
    }

    return (
        <div className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-caption-strong text-text-secondary">
                분류<span className="text-danger" aria-hidden> *</span>
            </label>
            {asText ? (
                <div className="flex gap-2">
                    <input
                        ref={ref}
                        id={id}
                        name={name}
                        value={value}
                        onChange={(e) => onChange(e.target.value)}
                        onBlur={onBlur}
                        maxLength={ITEM_CATEGORY_MAX}
                        placeholder={typing ? '새 분류 이름' : undefined}
                        required
                        aria-invalid={error ? true : undefined}
                        aria-describedby={describedBy}
                        autoFocus={switched}
                        className={`h-10 min-w-0 flex-1 rounded-md border bg-white px-3.5 text-body text-text outline-none placeholder:text-text-hint ${border}`}
                    />
                    {list && (
                        <Button variant="secondary" onClick={backToList}>
                            목록에서 고르기
                        </Button>
                    )}
                </div>
            ) : (
                <div className="relative">
                    <select
                        ref={ref}
                        id={id}
                        name={name}
                        value={value}
                        onChange={(e) => {
                            if (e.target.value === NEW_CATEGORY) {
                                setTyping(true)
                                setSwitched(true)
                                onChange('')
                            } else onChange(e.target.value)
                        }}
                        onBlur={onBlur}
                        aria-required
                        aria-invalid={error ? true : undefined}
                        aria-describedby={describedBy}
                        disabled={!list}
                        autoFocus={switched}
                        className={`h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body text-text outline-none disabled:cursor-default disabled:bg-surface-readonly ${border}`}
                    >
                        {/* 고르기 전 자리(다시 고를 수 없게 disabled) */}
                        <option value="" disabled>
                            {list ? '분류를 선택해 주세요' : '불러오는 중…'}
                        </option>
                        {options.map((category) => (
                            <option key={category} value={category}>
                                {category}
                            </option>
                        ))}
                        {list && <option value={NEW_CATEGORY}>새 분류 입력</option>}
                    </select>
                    <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
                </div>
            )}
            {error && (
                <p id={messageId} className="text-caption text-danger">
                    {error}
                </p>
            )}
            {/* 칸 오류와 따로: 목록을 못 받아도 글자 칸으로 저장할 수 있지만, 기존 분류를 고를 길도 남김 */}
            {loadFailed && (
                <p id={loadId} className="text-caption text-danger">
                    분류 목록을 불러오지 못했습니다.{' '}
                    <button type="button" onClick={() => void categories.refetch()} className="cursor-pointer underline">
                        다시 시도
                    </button>
                </p>
            )}
        </div>
    )
}

// 숫자 칸(단가, 기본 안전재고): 숫자만 남김. maxLength를 두지 않음: 쉼표 붙은 긴 숫자를 붙여 넣으면
// 숫자만 남기기 전에 잘려 다른 값으로 저장됨. 긴 숫자는 상한 검사가 막음
type NumberFieldProps = { control: Control<ItemForm>; name: 'unitPrice' | 'defaultSafetyStock'; label: string; placeholder: string }

function NumberField({ control, name, label, placeholder }: NumberFieldProps) {
    const {
        field: { ref, name: fieldName, value, onChange, onBlur },
        fieldState: { error },
    } = useController({ control, name })
    return (
        <TextField
            label={label}
            required
            inputMode="numeric"
            placeholder={placeholder}
            error={error?.message}
            ref={ref}
            name={fieldName}
            value={value}
            onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
            onBlur={onBlur}
        />
    )
}

type DescriptionFieldProps = {
    id: string
    error: string | undefined
    control: Control<ItemForm>
    register: UseFormReturn<ItemForm>['register']
}

// 설명(선택, 500자). 글자 수는 이 칸만 다시 그리게 따로 구독
function DescriptionField({ id, error, control, register }: DescriptionFieldProps) {
    const description = useWatch({ control, name: 'description' })
    const errorId = `${id}-error`
    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between">
                <label htmlFor={id} className="text-caption-strong text-text-secondary">
                    설명
                </label>
                <span className="text-caption text-text-hint">
                    {description.length} / {ITEM_DESCRIPTION_MAX}
                </span>
            </div>
            <textarea
                id={id}
                maxLength={ITEM_DESCRIPTION_MAX}
                rows={3}
                placeholder="예: 전륜 좌우 공용"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                {...register('description')}
                className={`h-24 resize-none rounded-md border bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint ${
                    error ? 'border-danger' : 'border-border-input focus:border-primary'
                }`}
            />
            {error && (
                <p id={errorId} className="text-caption text-danger">
                    {error}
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
            title="부품 정보를 불러오지 못했습니다"
            description="잠시 후 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
