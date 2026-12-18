// SO-02 거절 사유 모달. 400 details를 칸에 붙이려고 양식과 거절 요청을 이 모달이 같이 가짐
// 연 화면이 열 때마다 key를 바꿔 새로 만듦(닫을 때 없애면 커서가 연 버튼으로 돌아가지 않음)
import { useId, useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { IconChevronDown } from '@tabler/icons-react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { ApiError, SALES_ORDER_REJECT_REASONS, useRejectSalesOrder } from '@/shared/api'
import { Button, Modal, useToast } from '@/shared/ui'
import { REJECT_MEMO_MAX, rejectFormDefaults, rejectFormSchema, toRejectBody, type RejectForm } from '../model/rejectForm'
import { actionDoneMessage } from '../model/salesOrderActions'
import { orderSummaryLine, REJECT_REASON_LABEL, type OrderSummary } from '../model/salesOrderDetail'

type RejectModalProps = {
    open: boolean
    order: OrderSummary // 번호, 품목 수, 총 금액만 씀(목록 줄로도 열림)
    branchLabel: string // 요청 지점 이름(소속 목록을 못 받으면 코드)
    hasShortage: boolean // 여는 순간의 값. 목록은 가용 재고를 몰라 false
    onClose: () => void
    onUnknownOutcome: () => void // 응답 없음, 503이면 연 화면이 결과 확인을 시작
    onSucceeded: (refreshFrom: number) => void // 처리 훅이 준 다시 받기 경계로 연 화면이 잠금을 기록
}

export function RejectModal({ open, order, branchLabel, hasShortage, onClose, onUnknownOutcome, onSucceeded }: RejectModalProps) {
    const reject = useRejectSalesOrder()
    const showToast = useToast()
    const formId = useId()
    const fieldId = useId()
    const reasonRef = useRef<HTMLSelectElement | null>(null)
    const {
        register,
        handleSubmit,
        setError,
        setFocus,
        control,
        formState: { errors },
    } = useForm<RejectForm>({ defaultValues: rejectFormDefaults(hasShortage), resolver: zodResolver(rejectFormSchema) })
    const reasonCode = useWatch({ control, name: 'reasonCode' })
    const memo = useWatch({ control, name: 'memo' })
    const pending = reject.isPending
    const close = () => !pending && onClose()

    // 400 VALIDATION_ERROR면 칸 아래에 서버 문구를 붙이고 첫 칸으로 커서. 붙인 칸이 있으면 true
    const showFieldErrors = (error: ApiError) => {
        const details = (error.details ?? {}) as Record<string, unknown>
        const fields = (['reasonCode', 'memo'] as const).filter((field) => typeof details[field] === 'string')
        fields.forEach((field) => setError(field, { type: 'server', message: details[field] as string }))
        if (fields.length > 0) setFocus(fields[0])
        return fields.length > 0
    }

    // mutateAsync로 받아 응답 전에 화면을 나가도 결과가 기록되게 함. 그사이 사용자가 바뀌었으면 버림
    const submit = (values: RejectForm) => {
        const session = sessionGeneration()
        void reject.mutateAsync({ soNumber: order.soNumber, body: toRejectBody(values) }).then(
            ({ refreshFrom }) => {
                if (sessionGeneration() !== session) return
                onClose()
                showToast({ message: actionDoneMessage('reject', order.soNumber) })
                onSucceeded(refreshFrom)
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                // 400은 모달을 열어 둔 채 칸 아래에. 붙일 칸이 없으면 토스트로
                if (error instanceof ApiError && error.code === 'VALIDATION_ERROR' && showFieldErrors(error)) return
                onClose() // 모달이 열려 있으면 토스트가 가려져서 먼저 닫음
                const failure = failureOf(error)
                if (failure === 'unknown') onUnknownOutcome()
                // 이미 처리됨, 권한 없음 등은 서버 문구로. 재조회는 훅이 함
                if (failure === 'refused') showToast({ message: (error as ApiError).message })
            },
        )
    }

    const reason = register('reasonCode')
    const reasonErrorId = `${fieldId}-reason-message`
    const memoErrorId = `${fieldId}-memo-error`
    const isOther = reasonCode === 'OTHER'

    return (
        <Modal
            open={open}
            onClose={close}
            title="거절 사유"
            describedBy={`${fieldId}-context`}
            dismissible={!pending}
            initialFocusRef={reasonRef}
            footer={
                <>
                    {/* disabled 대신 aria-disabled라 처리 중에도 포커스가 버튼에 남음 */}
                    <Button variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                        취소
                    </Button>
                    <Button type="submit" form={formId} variant="danger" pending={pending}>
                        거절 확정
                    </Button>
                </>
            }
        >
            {/* noValidate: 브라우저 말풍선 대신 칸 아래 문구 */}
            <form id={formId} noValidate onSubmit={(e) => void handleSubmit(submit)(e)} className="flex flex-col gap-5">
                <div id={`${fieldId}-context`} className="text-caption text-text-secondary">
                    <p>{orderSummaryLine(order, branchLabel)}</p>
                    <p>거절하면 이 요청은 끝나요. 지점은 사유를 보고 새 요청을 등록해요.</p>
                </div>

                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${fieldId}-reason`} className="text-caption-strong text-text-secondary">
                        사유<span className="text-danger" aria-hidden> *</span>
                    </label>
                    {/* 키보드와 화면 읽기 기본 동작 때문에 브라우저 기본 select를 씀 */}
                    <div className="relative">
                        <select
                            {...reason}
                            ref={(el) => {
                                reason.ref(el)
                                reasonRef.current = el // 열 때 커서를 여기에
                            }}
                            id={`${fieldId}-reason`}
                            aria-required
                            aria-invalid={errors.reasonCode ? true : undefined}
                            aria-describedby={errors.reasonCode || hasShortage ? reasonErrorId : undefined}
                            className={`h-10 w-full cursor-pointer appearance-none rounded-md border bg-white pr-9 pl-3.5 text-body outline-none ${
                                reasonCode === '' ? 'text-text-hint' : 'text-text'
                            } ${errors.reasonCode ? 'border-danger' : 'border-border-input focus:border-primary'}`}
                        >
                            {/* 고르기 전 자리. 다시 고를 수는 없게 disabled */}
                            <option value="" disabled>
                                사유를 선택해 주세요
                            </option>
                            {SALES_ORDER_REJECT_REASONS.map((code) => (
                                <option key={code} value={code} className="text-text">
                                    {REJECT_REASON_LABEL[code]}
                                </option>
                            ))}
                        </select>
                        <IconChevronDown size={14} aria-hidden className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-text-secondary" />
                    </div>
                    {errors.reasonCode ? (
                        <p id={reasonErrorId} className="text-caption text-danger">
                            {errors.reasonCode.message}
                        </p>
                    ) : (
                        hasShortage && (
                            <p id={reasonErrorId} className="text-caption text-text-secondary">
                                재고가 부족한 품목이 있어 &apos;재고 부족&apos;을 먼저 골라 뒀어요
                            </p>
                        )
                    )}
                </div>

                <div className="flex flex-col gap-1.5">
                    <div className="flex items-baseline justify-between">
                        <label htmlFor={`${fieldId}-memo`} className="text-caption-strong text-text-secondary">
                            메모{isOther && <span className="text-danger" aria-hidden> *</span>}
                        </label>
                        <span className="text-caption text-text-hint">
                            {memo.length} / {REJECT_MEMO_MAX}
                        </span>
                    </div>
                    <textarea
                        id={`${fieldId}-memo`}
                        maxLength={REJECT_MEMO_MAX}
                        rows={3}
                        placeholder="지점에 전할 자세한 사유 (사유가 '기타'면 꼭 적어 주세요)"
                        aria-required={isOther || undefined}
                        aria-invalid={errors.memo ? true : undefined}
                        aria-describedby={errors.memo ? memoErrorId : undefined}
                        {...register('memo')}
                        className={`h-18 resize-none rounded-md border bg-white px-3.5 py-2.5 text-body text-text outline-none placeholder:text-text-hint ${
                            errors.memo ? 'border-danger' : 'border-border-input focus:border-primary'
                        }`}
                    />
                    {errors.memo && (
                        <p id={memoErrorId} className="text-caption text-danger">
                            {errors.memo.message}
                        </p>
                    )}
                </div>
            </form>
        </Modal>
    )
}
