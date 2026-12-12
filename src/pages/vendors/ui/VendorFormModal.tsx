// PO-05 공급사 추가, 수정 모달(520폭). 설계 docs/designs/po-vendors.md 2장.
// 양식과 저장 요청을 이 모달이 같이 가짐(거절 모달과 같은 이유: 서버 400 details와 409 코드 중복을 칸에 붙이려면 양식이 있는 곳에서
// 실패를 받아야 함). 입력 버림(취소, 닫기, Esc): 연 화면이 열 때마다 key를 바꿔 새로 만듦(거절 모달과 같음).
// 수정은 모달을 열며 상세를 받아 채움: 목록 응답에 담당자, 전화번호, 주소가 없고(#95 결정 A), 수정이 version 없는 전체 교체라
// 지금 서버 값으로 채워야 다른 사람이 바꾼 칸을 되돌리지 않음.
// 오류를 토스트가 아니라 모달 안에 보이는 때(모달을 열어 둘 때): 열린 모달은 최상위 층(top layer)이라 토스트가 dim 아래에 가려짐
import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { useForm, type UseFormReturn } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useCreateVendor, useUpdateVendor, useVendor, type VendorDetail } from '@/shared/api'
import { Button, Modal, StateMessage, TextField, useToast } from '@/shared/ui'
import { EMPTY_VENDOR_FORM, VENDOR_FORM_FIELDS, toVendorBody, vendorFormOf, vendorFormSchema, type VendorForm } from '../model/vendorForm'

export type VendorFormTarget = { mode: 'create' } | { mode: 'edit'; vendorCode: string } // 수정은 ⋮를 누른 줄의 코드(수정 전 코드)

type VendorFormModalProps = {
    open: boolean
    target: VendorFormTarget
    onClose: () => void
}

// 응답 없음, 503: 서버가 받았는지 모름. 추가를 다시 보내도 이미 됐으면 409(코드 중복)라 두 건이 되지 않고, 수정은 같은 값의
// 전체 교체라 다시 보내도 결과가 같음. 그래서 결과 확인 잠금(CM-08) 없이 안내만 하고 목록을 다시 받음(훅)
const UNKNOWN_OUTCOME = '저장 결과를 확인하지 못했습니다. 목록에서 확인한 뒤 다시 저장해 주세요.'

export function VendorFormModal({ open, target, onClose }: VendorFormModalProps) {
    const editCode = target.mode === 'edit' ? target.vendorCode : null
    const detail = useVendor(open ? editCode : null)
    // 양식을 채울 상세: 모달을 연 뒤 받아 온 값을 한 번만 잡아 둠(PO-02 수정과 같은 방식). 그 뒤 다시 받아도(창 포커스, 저장 중) 입력이 바뀌지 않음.
    // isFetchedAfterMount: 오프라인이면 조회가 멈춰(paused) isFetching이 false인 채 전에 받은 캐시가 남아 있어, 그 옛 값으로 채우지 않게
    // (PR #96 리뷰). 연결이 돌아와 받아 온 뒤에 채움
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
            const failure = failureOf(error) // 처리 요청 공통 나눔(features/order-recovery)
            if (failure === 'silent') return // 정지, 비밀번호 변경 필요: http 인터셉터가 다른 화면으로 옮김
            if (failure === 'unknown') {
                setFormError(UNKNOWN_OUTCOME)
                return
            }
            const refused = error as ApiError
            const details = (typeof refused.details === 'object' && refused.details !== null ? refused.details : {}) as Record<string, unknown>
            // 다른 공급사가 쓰는 코드: 입력을 둔 채 코드 칸 아래 서버 문구(재조회 안 함, 12/3)
            if (refused.code === 'VENDOR_CODE_DUPLICATE' && showFieldErrors({ vendorCode: refused.message })) return
            if (refused.code === 'VALIDATION_ERROR' && showFieldErrors(details)) return
            if (refused.status === 404) {
                // 수정 중에 다른 사람이 코드를 바꿈: 이 모달로는 더 할 게 없어 닫고 알림(목록은 훅이 다시 받음)
                onClose()
                showToast({ message: refused.message })
                return
            }
            setFormError(refused.message) // 권한 없음 등: 모달을 열어 둔 채(입력을 잃지 않게)
        }
        const body = toVendorBody(values)
        // 결과는 mutateAsync의 약속으로 받음: 응답 전에 화면을 나가도(뒤로 가기) 결과 토스트가 남게. 그사이 사용자가 바뀌었으면 버림
        // (거절 모달과 같음). 성공은 훅이 목록과 선택지를 다시 받은 뒤 옴. 토스트 코드는 서버 응답(저장된 코드)
        const session = sessionGeneration()
        const request =
            editCode === null
                ? create.mutateAsync(body).then((created) => `${created.vendorCode} 공급사를 추가했습니다.`)
                : // URL은 모달을 연 때의 코드, 본문 vendorCode는 코드 칸 값(12/3)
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
                    {/* 처리 중에는 aria-disabled: 커서가 머물던 버튼이 잠겨도 커서가 body로 빠지지 않게(거절 모달과 같음) */}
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

// 양식 칸. 수정은 상세를 받은 뒤에 생기므로 defaultValues로 처음부터 채움(reset 없이)
function VendorFields({ formId, editing, defaults, codeRef, onSubmit }: VendorFieldsProps) {
    const form = useForm<VendorForm>({ defaultValues: defaults, resolver: zodResolver(vendorFormSchema) })
    const {
        register,
        handleSubmit,
        setFocus,
        formState: { errors },
    } = form
    // 수정: 모달이 이미 열린 뒤 이 칸들이 생겨 Modal의 initialFocusRef가 못 옮김. 생길 때 첫 칸으로 커서
    useEffect(() => {
        if (editing) setFocus('vendorCode')
    }, [editing, setFocus])
    const code = register('vendorCode')

    return (
        // noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구
        <form id={formId} noValidate onSubmit={(e) => void handleSubmit((values) => onSubmit(values, form))(e)} className="flex flex-col gap-4">
            <TextField
                label="공급사 코드"
                required
                error={errors.vendorCode?.message}
                {...code}
                ref={(el) => {
                    code.ref(el)
                    codeRef.current = el // 추가: 열 때 커서를 여기에(Modal initialFocusRef)
                }}
            />
            <TextField
                label="공급사 이름"
                required
                error={errors.name?.message}
                hint={editing ? '이름을 바꿔도 이미 만든 구매 주문에는 그때 이름이 남습니다.' : undefined}
                {...register('name')}
            />
            <TextField label="담당자" {...register('contactPerson')} />
            <TextField label="전화번호" type="tel" {...register('phone')} />
            <TextField label="주소" {...register('address')} />
        </form>
    )
}

// 상세를 못 받음. 404는 그사이 다른 사람이 코드를 바꾼 것(공급사는 지우는 API가 없음)이라 다시 시도해도 같아서 버튼 없이 안내
function DetailFailed({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    if (error instanceof ApiError && error.status === 404)
        return <StateMessage tone="danger" title={error.message} description="다른 사람이 공급사 코드를 바꿨을 수 있습니다. 목록에서 다시 찾아 주세요." />
    return (
        <StateMessage
            tone="danger"
            title="공급사 정보를 불러오지 못했습니다"
            description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry}>
                    다시 시도
                </Button>
            }
        />
    )
}
