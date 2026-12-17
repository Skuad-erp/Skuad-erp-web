// PO-03 입고 모달(명세 PO-03 입고 모달, 설계 3-3): 입고일 하나 + 품목 표(읽기 전용, 입고 수량 = 주문 수량) → [입고 확정].
// 양식과 입고 요청을 이 모달이 같이 가짐: 서버 400 details를 칸에 붙이려면 useForm이 있는 곳에서 실패를 받아야 해서(발주 RejectModal과 같음).
// 이 모달 자체가 확인 단계라 확인 모달을 한 번 더 띄우지 않음. 연 화면이 열 때마다 key를 바꿔 새로 만듦(지난번 입력 버림, 고정 입고일을 다시 읽음)
// - 성공: 닫고 토스트, 잠금 기록(처리 뒤 상태를 다시 받을 때까지)
// - 400 입고일: 모달을 연 채 칸 아래 서버 문구
// - 결과 모름(응답 없음, 503): 닫고 상세의 띠와 잠금으로 넘김, 보낸 본문을 고정(다시 열면 같은 입고일로만, 설계 5장 ⑥)
// - 422 이미 반영됨: 닫고 결과 확인(다시 보내지 않음, 본문은 고정하지 않음 — 처음 요청의 본문을 몰라서, 발주 출고와 같음)
// - 그 밖의 거절(409 등): 닫고 서버 문구 토스트, 재조회는 처리 훅이 걸어 둠(12/2)
import { useId, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { failureOf, isAlreadyApplied, refusalMessage, sessionGeneration } from '@/features/order-recovery'
import { ApiError, useReceivePurchaseOrder, type PurchaseOrderDetail } from '@/shared/api'
import { formatNumber, seoulToday } from '@/shared/lib'
import { Button, Modal, UnitChip, useToast } from '@/shared/ui'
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
    const dateRef = useRef<HTMLInputElement | null>(null)
    const warehouseName = useWarehouseName(order.targetWarehouseCode)
    const warehouseLabel = warehouseName ?? order.targetWarehouseCode // 못 찾으면 코드(설계 5장 ⑨)
    // 결과를 모른 입고의 본문: 입고 본문일 때만(지금은 입고 하나뿐이지만 발주와 같은 읽기)
    const fixed = recovery.fixedBodyOf(poNumber)
    const fixedBody = fixed?.action === 'receive' ? fixed.body : null

    const {
        register,
        handleSubmit,
        setError,
        setFocus,
        formState: { errors },
    } = useForm<ReceiveForm>({ defaultValues: receiveFormDefaults(fixedBody?.receivedDate ?? null), resolver: zodResolver(receiveFormSchema) })
    const pending = receive.isPending
    const close = () => !pending && onClose()

    // 결과는 mutateAsync의 약속으로 받음: 응답 전에 화면을 나가도 결과 확인과 잠금이 기록되게. 그사이 사용자가 바뀌었으면 버림
    // (발주 RejectModal과 같음)
    const submit = (values: ReceiveForm) => {
        // 모달을 연 뒤에 이 주문이 잠겼거나 다른 입고일로 고정됐으면(앞 화면에서 보낸 입고가 늦게 결과 모름으로 끝남) 보내지 않고 닫음.
        // 닫으면 상세의 띠가 이유를 알림(발주 출고 화면과 같은 판단, PR #70 리뷰)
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
                // 422 다른 내용으로 이미 반영됨: 서버 문구 토스트, 다시 보내지 않고 결과 확인(발주 출고와 같음, #118)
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
                // 서버 문구 토스트. 입고일 말고 다른 칸의 400(lines[i].receivedQuantity, Inventory가 넘긴 줄 사유 등)은 details의 서버 문구(#118)
                if (failure === 'refused') showToast({ message: refusalMessage(error as ApiError) })
            },
        )
    }

    const date = register('receivedDate')
    const messageId = `${fieldId}-date-message`
    let message = '오늘 또는 지난 날짜만 고를 수 있어요'
    if (fixedBody) message = '응답을 받지 못한 입고와 같은 날짜로만 다시 보낼 수 있습니다. 이 탭을 새로 고치거나 로그아웃하면 풀립니다.'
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
                    {/* 처리 중에는 aria-disabled: 커서가 머물던 버튼이 잠겨도 커서가 body로 빠지지 않게(ConfirmModal과 같음) */}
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
                {/* 전량 입고만(D-02, AC-14). 문구는 명세에 없어 웹이 정함(설계 3-3) */}
                <div id={`${fieldId}-context`} className="text-caption text-text-secondary">
                    <p>
                        {poNumber} {order.vendorName} {order.lines.length}개 품목
                    </p>
                    <p>
                        주문 수량 전부를 {warehouseLabel}에 입고합니다. 일부만 들어왔다면 입고하지 말고 공급사와 확인해 주세요.
                    </p>
                </div>

                {/* 브라우저 기본 날짜 칸, 고를 수 있는 끝은 서울 기준 오늘, 아래 한계 없음(발주 출고일 칸과 같음) */}
                <div className="flex flex-col gap-1.5">
                    <label htmlFor={`${fieldId}-date`} className="text-caption-strong text-text-secondary">
                        입고일<span className="text-danger" aria-hidden> *</span>
                    </label>
                    <input
                        {...date}
                        ref={(el) => {
                            date.ref(el)
                            dateRef.current = el // 열 때 커서를 여기에(Modal initialFocusRef)
                        }}
                        id={`${fieldId}-date`}
                        type="date"
                        max={seoulToday()}
                        readOnly={fixedBody !== null}
                        aria-required
                        aria-invalid={errors.receivedDate ? true : undefined}
                        aria-describedby={messageId}
                        className={`h-10 w-full rounded-md border px-3.5 text-body text-text outline-none ${fixedBody ? 'bg-surface-readonly' : 'bg-white'} ${
                            errors.receivedDate ? 'border-danger' : 'border-border-input focus:border-primary'
                        }`}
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

// 품목 표(읽기 전용): 부품, 단위, 주문 수량, 입고 수량(= 주문 수량, 회색 글자, 설계 3-3). 품목이 많으면(최대 100줄) 표 안에서 스크롤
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
                        <th scope="col" className="text-center font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-right font-normal">
                            주문 수량
                        </th>
                        <th scope="col" className="pr-4 text-right font-normal">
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
                            <td className="text-center">
                                <UnitChip unit={line.unit} />
                            </td>
                            <td className="text-right text-body text-text">{formatNumber(line.orderedQuantity)}</td>
                            {/* 전량이라 고칠 수 없음: 입력 칸이 아니라 회색 글자 */}
                            <td className="pr-4 text-right text-body text-text-secondary">{formatNumber(line.orderedQuantity)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    )
}
