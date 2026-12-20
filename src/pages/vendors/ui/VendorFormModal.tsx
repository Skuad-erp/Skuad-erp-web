// PO-05 공급사 추가, 수정 모달. 400 details와 코드 중복을 칸에 붙이려고 저장 요청도 모달이 가짐
// 수정은 열 때 상세를 받아 채움: version 없는 전체 교체라 옛 값으로 채우면 다른 사람이 바꾼 칸을 되돌림
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useCreateVendor, useUpdateVendor, useVendor, type VendorDetail } from '@/shared/api'
import { Button, Modal, StateMessage, TextField, useToast } from '@/shared/ui'
import { EMPTY_VENDOR_FORM, VENDOR_FORM_FIELDS, toVendorBody, vendorFormOf, vendorFormSchema, type VendorForm } from '../model/vendorForm'

export type VendorFormTarget = { mode: 'create' } | { mode: 'edit'; vendorCode: string } // 수정 전 코드

type VendorFormModalProps = {
    open: boolean
    target: VendorFormTarget
    onClose: () => void
}

// 응답 없음, 503: 다시 보내도 추가는 코드 중복 409, 수정은 같은 값 전체 교체라 CM-08 잠금 없이 안내만
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'

export function VendorFormModal({ open, target, onClose }: VendorFormModalProps) {
    const editCode = target.mode === 'edit' ? target.vendorCode : null
    const detail = useVendor(open ? editCode : null)
    // 모달을 연 뒤 받아 온 상세를 한 번만 잡아 둠(다시 받아도 입력이 안 바뀜)
    // isFetchedAfterMount: 오프라인이면 조회가 멈춘 채 옛 캐시가 남아 있어 그 값으로 채우지 않게
    const [opened, setOpened] = useState<VendorDetail | null>(null)
    if (opened === null && detail.data && detail.isFetchedAfterMount && !detail.isFetching && !detail.isError) setOpened(detail.data)

    const create = useCreateVendor()
    const update = useUpdateVendor()
    const showToast = useToast()
    const formId = useId()
    const codeRef = useRef<HTMLInputElement | null>(null)
    const [formError, setFormError] = useState<string | null>(null)
    const pending = create.isPending || update.isPending
    const close = () => !pending && onClose()
    const defaults = editCode === null ? EMPTY_VENDOR_FORM : opened && vendorFormOf(opened)

    const submit = (values: VendorForm, form: UseFormReturn<VendorForm>) => {
        setFormError(null)
        // 서버 문구를 칸 아래에, 첫 칸으로 커서. 붙인 칸이 있으면 true
        const showFieldErrors = (details: Record<string, unknown>) => {
            const fields = VENDOR_FORM_FIELDS.filter((field) => typeof details[field] === 'string')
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
            // 다른 공급사가 쓰는 코드: 입력을 둔 채 코드 칸 아래 서버 문구
            if (refused.code === 'VENDOR_CODE_DUPLICATE' && showFieldErrors({ vendorCode: refused.message })) return
            if (refused.code === 'VALIDATION_ERROR' && showFieldErrors(details)) return
            if (refused.status === 404) {
                // 수정 중에 다른 사람이 코드를 바꿈: 할 게 없어 닫고 알림
                onClose()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // 권한 없음 등은 입력을 잃지 않게 모달을 열어 둠
        }
        const body = toVendorBody(values)
        // mutateAsync로 받아 응답 전에 화면을 나가도 토스트가 남음. 그사이 사용자가 바뀌었으면 버림
        const session = sessionGeneration()
        const request =
            editCode === null
                ? create.mutateAsync(body).then((created) => `${created.vendorCode} 공급사를 추가했습니다.`)
                : // URL은 수정 전 코드, 본문 vendorCode는 코드 칸 값
                  update.mutateAsync({ vendorCode: editCode, body }).then((saved) => `${saved.vendorCode} 공급사 정보를 저장했습니다.`)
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
            title={editCode === null ? '공급사 추가' : '공급사 수정'}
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
                    <VendorFields formId={formId} editing={editCode !== null} defaults={defaults} codeRef={codeRef} onSubmit={submit} />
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

type VendorFieldsProps = {
    formId: string
    editing: boolean
    defaults: VendorForm
    codeRef: RefObject<HTMLInputElement | null>
    onSubmit: (values: VendorForm, form: UseFormReturn<VendorForm>) => void
}

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 바로 채움
function VendorFields({ formId, editing, defaults, codeRef, onSubmit }: VendorFieldsProps) {
    const form = useForm<VendorForm>({ defaultValues: defaults, resolver: zodResolver(vendorFormSchema) })
    const {
        register,
        handleSubmit,
        setFocus,
        formState: { errors },
    } = form
    // 수정은 모달이 열린 뒤 칸이 생겨 initialFocusRef가 못 옮김. 첫 칸으로 커서
    useEffect(() => {
        if (editing) setFocus('vendorCode')
    }, [editing, setFocus])
    const code = register('vendorCode')

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            {/* 예시는 시드에 없는 값. 형식은 서버 규칙(12/21 반영, Procurement #23) */}
            <TextField
                label="공급사 코드"
                required
                placeholder="예: VD-000"
                hint="VD- 뒤에 숫자 3자리 이상, 다른 공급사와 같은 코드 불가"
                error={errors.vendorCode?.message}
                {...code}
                ref={(el) => {
                    code.ref(el)
                    codeRef.current = el // 추가 모달을 열 때 커서를 여기에
                }}
            />
            <TextField
                label="공급사 이름"
                required
                error={errors.name?.message}
                placeholder="예: 대한오토부품"
                hint={editing ? '기존 구매 주문에는 이전 이름 유지' : '구매 주문에 이 이름으로 표시'}
                {...register('name')}
            />
            {/* 담당자와 전화번호는 짧은 한 묶음이라 한 줄에 반씩(부품 모달 단가, 안전재고와 같음) */}
            <div className="grid grid-cols-2 gap-4">
                <TextField label="담당자" placeholder="예: 홍길동" {...register('contactPerson')} />
                <TextField label="전화번호" type="tel" placeholder="예: 031-123-4567" {...register('phone')} />
            </div>
            <TextField label="주소" placeholder="예: 경기도 수원시 영통구" {...register('address')} />
        </form>
    )
}

// 상세를 못 받음. 404는 그사이 코드가 바뀐 것이라 다시 시도해도 같아서 버튼 없이 안내
function DetailFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404)
        return <StateMessage tone="danger" title={error.message} description="목록을 새로 고친 뒤 다시 확인해 주세요." />
    return (
        <StateMessage
            tone="danger"
            title="공급사 정보를 불러오지 못했습니다"
            description="잠시 후 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
