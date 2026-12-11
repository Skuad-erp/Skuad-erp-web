// PO-03 구매 주문 상세(본사 세 역할): 머리(번호, 상태) + 주문 정보 카드 + 주문 품목 카드. SO-02 상세와 같은 틀(설계 3-2).
// 화면 상태 4가지: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10).
// 상태별 버튼(수정, 확정, 취소, 입고 처리)과 처리 결과 띠는 처리 커밋에서 더함(설계 6장 2번 이슈 ④, ⑤)
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { ApiError, usePurchaseOrder, useWarehouseOptions, type PurchaseOrderDetail } from '@/shared/api'
import { formatDateTime, formatNumber, seoulToday } from '@/shared/lib'
import { Card, DetailLoading, InfoCell, InfoGrid, InfoLine, UnitChip } from '@/shared/ui'
import { delayedDaysOf } from '../model/purchaseOrderDetail'
import { PurchaseOrderHeader, PurchaseOrderLoadFailed, PurchaseOrderNotFound } from './detailParts'

// 주소의 번호를 key로 본문을 새로 만듦: 방문 기록으로 상세에서 다른 상세로 바로 옮기면 React가 컴포넌트를 그대로 두어
// 앞 주문의 화면 상태가 다음 주문에 남음(SO-02와 같은 이유, PR #65 리뷰). 처리 커밋에서 모달 상태가 생기면 필요해서 지금 둠
export function PurchaseOrderDetailPage() {
    const { poNumber = '' } = useParams()
    return <PurchaseOrderDetailView key={poNumber} poNumber={poNumber} />
}

function PurchaseOrderDetailView({ poNumber }: { poNumber: string }) {
    const order = usePurchaseOrder(poNumber)

    // 데이터 → 오류 → 로딩 순: 다시 불러오기가 실패해도 보던 상세를 지우지 않음(SO-02, 목록 DataTable과 같은 기준).
    // 404면 shared/api가 캐시를 null로 비워 여기서 '찾을 수 없음'
    let body: ReactNode
    if (order.data) body = <DetailBody order={order.data} />
    else if (order.error instanceof ApiError && order.error.status === 404) body = <PurchaseOrderNotFound />
    else if (order.isError) body = <PurchaseOrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <DetailLoading />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            <PurchaseOrderHeader poNumber={poNumber} status={order.data?.status} backTo="/purchase-orders" />
            {body}
        </div>
    )
}

function DetailBody({ order }: { order: PurchaseOrderDetail }) {
    return (
        <>
            <OrderInfoCard order={order} />
            <LinesCard order={order} />
        </>
    )
}

// '주문 정보' 카드: 4칸 x 2줄 + 메모(설계 3-2, SO-02 요청 정보와 같은 꼴). 작성, 확정, 입고 담당자와 일시도 여기에(처리 이력 카드 없음, 명세 PO-03).
// 담당자는 사번만(상세에 이름 칸이 없음, 설계 2장)
function OrderInfoCard({ order }: { order: PurchaseOrderDetail }) {
    // 납품 창고 이름: 상세에 코드만 와서 창고 선택지(활성)에서 찾음. 못 찾으면(비활성 창고, 받기 전이나 실패) 코드만(설계 5장 ⑨)
    const warehouses = useWarehouseOptions()
    const warehouseName = warehouses.data?.find((w) => w.warehouseCode === order.targetWarehouseCode)?.name
    const delayedDays = delayedDaysOf(order, seoulToday())
    return (
        <Card title="주문 정보">
            <InfoGrid>
                {/* 공급사 이름은 주문할 때 저장한 이름, 코드는 지금 공급사 코드(설계 2장) */}
                <InfoCell label="공급사" value={order.vendorName} meta={order.vendorCode} />
                <InfoCell
                    label="납품 창고"
                    value={warehouseName ?? order.targetWarehouseCode}
                    meta={warehouseName ? order.targetWarehouseCode : undefined}
                />
                {/* 지연이면 빨간 글자와 며칠 지났는지(목록의 '지연'과 같은 기준) */}
                <InfoCell
                    label="도착 예정일"
                    value={
                        delayedDays > 0 ? (
                            <span className="text-danger">
                                {order.expectedArrivalDate} <span className="text-label">지연 {formatNumber(delayedDays)}일</span>
                            </span>
                        ) : (
                            (order.expectedArrivalDate ?? '—')
                        )
                    }
                />
                {/* 실제 입고일(업무일)은 입고 완료만 있음 */}
                <InfoCell label="실제 입고일" value={order.receivedDate ?? '—'} />
                {/* 일시가 없으면(실제 서버의 시드 주문, handoff 7장 신다솔 ⑧) 사번만 */}
                <InfoCell label="작성" value={order.createdBy} meta={order.createdAt ? formatDateTime(order.createdAt) : undefined} />
                {/* 시드 주문은 확정 시각 없이 확정일만 있어서 그 날짜를(D-11, 시각을 지어내지 않음) */}
                <InfoCell
                    label="확정"
                    value={order.confirmedBy ?? '—'}
                    meta={order.confirmedAt ? formatDateTime(order.confirmedAt) : (order.confirmedDate ?? undefined)}
                />
                <InfoCell label="입고" value={order.receivedBy ?? '—'} meta={order.receivedAt ? formatDateTime(order.receivedAt) : undefined} />
                <InfoCell label="총금액" value={<span className="text-heading">₩{formatNumber(order.totalAmount)}</span>} />
            </InfoGrid>
            {/* 메모는 여러 줄일 수 있어 줄바꿈을 그대로 보임 */}
            <InfoLine label="메모">
                <span className="whitespace-pre-line">{order.note ?? '—'}</span>
            </InfoLine>
        </Card>
    )
}

// '주문 품목' 카드: 부품(이름, SKU), 단위, 단가, 주문 수량, 입고 수량, 금액(설계 3-2). 표 모양은 SO-02 요청 품목 카드와 같음.
// 입고 수량은 입고 완료일 때만 값(서버는 입고 전에도 0을 줘서, 0과 '아직 안 들어옴'이 섞이지 않게 "—")
function LinesCard({ order }: { order: PurchaseOrderDetail }) {
    const received = order.status === 'RECEIVED'
    return (
        <Card title="주문 품목" badge={`${order.lines.length}품목`}>
            <table className="w-full table-fixed border-collapse">
                <colgroup>
                    <col />
                    <col className="w-20" />
                    <col className="w-32" />
                    <col className="w-28" />
                    <col className="w-28" />
                    <col className="w-36" />
                </colgroup>
                <thead className="bg-surface-subtle text-caption text-text-secondary">
                    <tr className="h-9">
                        <th scope="col" className="pl-6 text-left font-normal">
                            부품
                        </th>
                        <th scope="col" className="text-center font-normal">
                            단위
                        </th>
                        <th scope="col" className="text-right font-normal">
                            단가 (원)
                        </th>
                        <th scope="col" className="text-right font-normal">
                            주문 수량
                        </th>
                        <th scope="col" className="text-right font-normal">
                            입고 수량
                        </th>
                        <th scope="col" className="pr-6 text-right font-normal">
                            금액 (원)
                        </th>
                    </tr>
                </thead>
                <tbody>
                    {order.lines.map((line) => (
                        <tr key={line.lineNo} className="h-14 border-b border-divider">
                            <td className="truncate pl-6">
                                <p className="truncate text-body-strong text-text">{line.itemName}</p>
                                <p className="truncate text-caption text-text-secondary">{line.sku}</p>
                            </td>
                            <td className="text-center">
                                <UnitChip unit={line.unit} />
                            </td>
                            {/* 단가는 주문할 때 저장한 값(AC-06) */}
                            <td className="text-right text-body text-text">{formatNumber(line.unitPrice)}</td>
                            <td className="text-right text-body-strong text-text">{formatNumber(line.orderedQuantity)}</td>
                            <td className="text-right text-body text-text">
                                {received ? formatNumber(line.receivedQuantity) : <span className="text-text-hint">—</span>}
                            </td>
                            <td className="pr-6 text-right text-body-strong text-text">₩{formatNumber(line.lineAmount)}</td>
                        </tr>
                    ))}
                </tbody>
            </table>

            {/* 아래 줄: 품목 수와 총금액(SO-02 품목 카드 아래 줄과 같은 자리) */}
            <div className="flex h-12 items-center justify-between px-6">
                <p className="text-caption text-text-secondary">총 {order.lines.length}품목</p>
                <p className="flex items-baseline gap-2">
                    <span className="text-caption text-text-secondary">총금액</span>
                    <span className="text-heading text-text">₩{formatNumber(order.totalAmount)}</span>
                </p>
            </div>
        </Card>
    )
}
