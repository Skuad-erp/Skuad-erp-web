// PO-03 입고 모달: 입고일과 품목 표. 모달 자체가 확인 단계라 확인 모달을 또 띄우지 않음.
// 400 details를 칸에 붙이려고 양식과 입고 요청을 이 모달이 같이 가짐
import { useId, useRef } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { failureOf, isAlreadyApplied, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useReceivePurchaseOrder, type PurchaseOrderDetail } from '@/shared/api'
import { formatNumber, seoulToday } from '@/shared/lib'
import { Button, DateInput, Modal, UnitChip, useToast } from '@/shared/ui'
import type { PurchaseOrderRecovery } from '../model/orderRecovery'
import { actionDoneMessage } from '../model/purchaseOrderActions'
import { useWarehouseName } from '../model/purchaseOrderDetail'
import { receiveFormDefaults, receiveFormSchema, toReceiveBody, type ReceiveForm } from '../model/receiveForm'

type ReceiveModalProps = {
    open: boolean
    order: PurchaseOrderDetail // 확정 상태의 상세
    recovery: Pick<PurchaseOrderRecovery, 'start' | 'succeed' | 'lockOf' | 'fixedBodyOf' | 'fixBody' | 'releaseBody'>
    onClose: () => void
}

export function ReceiveModal({ open, order, recovery, onClose }: ReceiveModalProps) {
    const { poNumber } = order
    const receive = useReceivePurchaseOrder()
    const showToast = useToast()
    const formId = useId()
    const fieldId = useId()
    const dateRef = useRef<HTMLButtonElement | null>(null)
    const warehouseName = useWarehouseName(order.targetWarehouseCode)
    const warehouseLabel = warehouseName ?? order.targetWarehouseCode // 못 찾으면 코드
    // 결과를 모른 입고의 본문
    const fixed = recovery.fixedBodyOf(poNumber)
    const fixedBody = fixed?.action === 'receive' ? fixed.body : null

    const {
        control,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors },
    } = useForm<ReceiveForm>({ defaultValues: receiveFormDefaults(fixedBody?.receivedDate ?? null), resolver: zodResolver(receiveFormSchema) })
    const pending = receive.isPending
    const close = () => !pending && onClose()

    // 결과는 mutateAsync의 약속으로 받음: 응답 전에 화면을 나가도 결과 확인과 잠금이 기록되게. 그사이 사용자가 바뀌었으면 버림
    const submit = (values: ReceiveForm) => {
        // 모달을 연 뒤 이 주문이 잠겼거나 다른 입고일로 고정됐으면(앞서 보낸 입고가 늦게 결과 모름으로 끝남) 보내지 않고 닫음
        if (recovery.lockOf(poNumber) !== null || (fixedBody !== null && fixedBody.receivedDate !== values.receivedDate)) {
            onClose()
            return
        }
        const body = fixedBody ?? toReceiveBody(values, order.lines)
        const session = sessionGeneration()
        void receive.mutateAsync({ poNumber, body }).then(
            ({ refreshFrom }) => {
                if (sessionGeneration() !== session) return
                onClose()
                showToast({ message: actionDoneMessage('receive', poNumber) })
                recovery.succeed(poNumber, 'receive', refreshFrom) // 고정 본문도 여기서 풂
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                // 400: 서버가 그 본문을 받지 않았다고 확정한 답이라 고정을 풂. 입고일 문구가 있으면 모달을 연 채 칸 아래에
                if (error instanceof ApiError && error.code === 'VALIDATION_ERROR') {
                    recovery.releaseBody(poNumber)
                    const message = (error.details as Record<string, unknown> | null)?.receivedDate
                    if (typeof message === 'string') {
                        setError('receivedDate', { type: 'server', message })
                        setFocus('receivedDate')
                        return
                    }
                }
                onClose() // 닫고 알림: 열린 동안은 토스트가 dim 아래에 가려짐
                // 422 이미 반영됨: 다시 보내지 않고 결과 확인. 처음 요청의 본문을 몰라 고정하지 않음
                if (isAlreadyApplied(error)) {
                    showToast({ message: (error as ApiError).message })
                    recovery.start(poNumber, 'receive', 'applied')
                    return
                }
                const failure = failureOf(error, { changesStock: true })
                if (failure === 'unknown') {
                    recovery.fixBody(poNumber, { action: 'receive', body })
                    recovery.start(poNumber, 'receive')
                    return
                }
                // 서버 문구 토스트. 입고일 말고 다른 칸의 400은 details의 서버 문구
                if (failure === 'refused') showToast({ message: refusalMessage(error as ApiError) })
            },
        )
    }

    const messageId = `${fieldId}-date-message`
    let message = '오늘까지 선택 가능'
    if (fixedBody) message = '응답을 받지 못한 입고와 같은 날짜로만 다시 보낼 수 있습니다.'
    if (errors.receivedDate?.message) message = errors.receivedDate.message

    return (
        <Modal
            open={open}
            onClose={close}
            title="입고 처리"
            describedBy={`${fieldId}-context`}
            dismissible={!pending}
            initialFocusRef={dateRef}
            footer={
                <>
                    {/* 처리 중에는 disabled 대신 aria-disabled라 커서가 버튼에 남음 */}
                    <Button variant="secondary" aria-disabled={pending || undefined} onClick={close} className={pending ? 'cursor-default' : ''}>
                        취소
                    </Button>
                    <Button type="submit" form={formId} pending={pending}>
                        입고 확정
                    </Button>
                </>
            }
        >
            {/* noValidate: 브라우저 기본 검사 말풍선 대신 칸 아래 문구 */}
            <form id={formId} noValidate onSubmit={(e) => void handleSubmit(submit)(e)} className="flex flex-col gap-5">
                {/* 전량 입고만. 문구는 명세에 없어 웹이 정함 */}
                <div id={`${fieldId}-context`} className="text-caption text-text-secondary">
                    <p>
                        {poNumber} {order.vendorName} {order.lines.length}개 품목
                    </p>
                    <p>
                        주문 수량 전부를 {warehouseLabel}에 입고합니다. 일부만 들어왔다면 입고하지 말고 공급사와 확인해 주세요.
                    </p>
                </div>

                {/* 끝은 서울 기준 오늘, 아래 한계 없음 */}
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${fieldId}-date`} className="text-caption-strong text-text-secondary">
                        입고일<span className="text-danger" aria-hidden> *</span>
                    </label>
                    <Controller
                        name="receivedDate"
                        control={control}
                        render={({ field }) => (
                            <DateInput
                                id={`${fieldId}-date`}
                                label="입고일"
                                required
                                value={field.value}
                                onChange={field.onChange}
                                onBlur={field.onBlur}
                                ref={(el) => {
                                    field.ref(el)
                                    dateRef.current = el // 열 때 커서를 여기에
                                }}
                                max={seoulToday()}
                                readOnly={fixedBody !== null}
                                invalid={!!errors.receivedDate}
                                describedBy={messageId}
                            />
                        )}
                    />
                    <p id={messageId} className={`text-caption ${errors.receivedDate ? 'text-danger' : 'text-text-secondary'}`}>
                        {message}
                    </p>
                </div>

                <ReceiveLinesTable order={order} />
            </form>
        </Modal>
    )
}

// 품목 표(읽기 전용). 품목이 많으면(최대 100줄) 표 안에서 스크롤
function ReceiveLinesTable({ order }: { order: PurchaseOrderDetail }) {
    return (
        <div className="max-h-64 overflow-y-auto rounded-md border border-divider">
            <table className="w-full table-fixed border-collapse">
                <caption className="sr-only">입고 품목</caption>
                <colgroup>
                    <col />
                    <col className="w-16" />
                    <col className="w-20" />
                    <col className="w-20" />
                </colgroup>
                <thead className="sticky top-0 bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-4 text-left font-normal">
                            부품
                        </th>
                        <th scope="col" className="text-left font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-left font-normal">
                            주문 수량
                        </th>
                        <th scope="col" className="pr-4 text-left font-normal">
                            입고 수량
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {order.lines.map((line) => (
                        <tr key={line.lineNo} className="h-12 border-t border-divider">
                            <td className="truncate pl-4">
                                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
                            </td>
                            <td className="text-left">
                                <UnitChip unit={line.unit} />
                            </td>
                            <td className="text-left text-body text-text">{formatNumber(line.orderedQuantity)}</td>
                            {/* 전량이라 고칠 수 없음: 입력 칸이 아니라 회색 글자 */}
                            <td className="pr-4 text-left text-body text-text-secondary">{formatNumber(line.orderedQuantity)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
