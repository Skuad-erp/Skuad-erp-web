// SO-03 출고 처리 — 본사(ADMIN, HQ_MANAGER, HQ_STAFF — 라우트 RequireRole HQ, P/S D-01)가 승인됨 주문을 요청 수량 전량으로 출고
// (화면 명세 SO-03, FR-SO-09). 출고 창고는 주문에 고정이고 수량 입력은 없음(FR-SO-08, AC-19, AC-20).
// 화면 상태 4가지는 SO-02와 같음: 불러오는 중, 내용, 찾을 수 없음(404), 조회 실패(CM-10). 승인됨이 아니면 양식 대신 안내
// (SO-03 설계 결정 ⑨ — 바로 SO-02로 옮기면 다른 사람이 먼저 출고한 때 화면이 말없이 바뀌어 이유를 모름)
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { ApiError, useSalesOrder, useTenancyName, type SalesOrderDetail, type SalesOrderStatus } from '@/shared/api'
import { useAuthStore } from '@/shared/auth'
import { Button, StateMessage } from '@/shared/ui'
import { useOrderRecovery } from '../model/orderRecovery'
import { actionsFor, actionTargetOf } from '../model/salesOrderActions'
import { shortageRowsOf, type ShortageRow } from '../model/salesOrderDetail'
import { SALES_ORDER_STATUS_LABEL } from '../model/salesOrderList'
import { useReturnToDetail } from '../model/useGoBack'
import { Card, DetailHeader, InfoCell, InfoGrid, LoadingBody, OrderLoadFailed, OrderNotFound } from './detailParts'
import { Notice } from './Notice'
import { RecoveryNotice } from './RecoveryNotice'
import { ShipLinesCard } from './ShipLinesCard'
import { ShortageTable } from './ShortageTable'

// 주소의 번호를 key로 본문을 새로 만듦 — 방문 기록으로 다른 주문의 출고 화면으로 바로 옮겨도 앞 주문의 입력이 남지 않게(SO-02와 같은 이유)
export function SalesOrderShipPage() {
    const { soNumber = '' } = useParams()
    return <ShipView key={soNumber} soNumber={soNumber} />
}

function ShipView({ soNumber }: { soNumber: string }) {
    const user = useAuthStore((s) => s.user)
    // 들어올 때 늘 새로 받음 — 현재고를 화면을 연 때 값으로(SO-03 설계 결정 ⑩)
    const order = useSalesOrder(soNumber, { refetchOnMount: 'always' })
    // 이 주문만 — 결과 확인(CM-08), 처리했지만 못 받음, 출고 409 대체 줄은 SO-02, SO-01과 같은 주문별 복구 상태에서 읽음
    const recovery = useOrderRecovery(
        {
            dataUpdatedAt: order.dataUpdatedAt,
            isError: order.isError,
            isFetching: order.isFetching,
            refetch: order.refetch,
        },
        soNumber,
    )

    if (!user) return null // RequireAuth 안쪽이라 오지 않음

    // 데이터 → 오류 → 로딩 순(SO-02와 같음). 출고할 수 있는지는 상세 버튼과 같은 규칙(actionsFor) — 라우트가 본사만 들이므로
    // 거짓이면 승인됨이 아닌 주문
    let body: ReactNode
    if (order.data) {
        body = actionsFor(actionTargetOf(order.data), user).ship ? (
            <ShipBody
                order={order.data}
                // 출고 409 뒤 상세를 다시 받지 못했을 때만 쓰는 부족 줄(SO-02 승인과 같은 방식, SO-03 설계 결정 ④). 새로 받으면 그 상세로 그림
                fallbackShortages={recovery.shortageOf(soNumber) ?? []}
                reloading={order.isFetching}
                onReload={() => void order.refetch()}
            />
        ) : (
            <NotShippable soNumber={soNumber} status={order.data.status} />
        )
    }
    // 없는 번호, 다른 지점 주문 — 있는지 숨김(공통 규칙 404)
    else if (order.error instanceof ApiError && order.error.status === 404) body = <OrderNotFound />
    else if (order.isError) body = <OrderLoadFailed onRetry={() => void order.refetch()} />
    else body = <LoadingBody />

    return (
        <div className="flex flex-col gap-4 px-8 pt-7 pb-8">
            {/* 뒤로는 온 곳으로, 기록이 없으면 상세로(SO-03 설계 결정 ⑪ — Figma 레이어 이름 'SO-02로'와 다름) */}
            <DetailHeader soNumber={soNumber} status={order.data?.status} page="출고 처리" backTo={`/sales-orders/${soNumber}`} />
            {recovery.notices.map(({ soNumber: key, lock }) => (
                <RecoveryNotice key={key} lock={lock} retrying={order.isFetching} onRetry={() => recovery.retry(key)} />
            ))}
            {body}
        </div>
    )
}

type ShipBodyProps = {
    order: SalesOrderDetail // 승인됨
    fallbackShortages: readonly ShortageRow[]
    reloading: boolean
    onReload: () => void
}

function ShipBody({ order, fallbackShortages, reloading, onReload }: ShipBodyProps) {
    const branchName = useTenancyName(order.branchCode)
    // 부족 줄 — 출고 창고 현재고 < 출고 수량. 들어올 때 이미 부족하거나 출고 409 뒤 다시 받은 상세로(화면 명세 SO-03 '부족 품목 표시')
    const lineShortages = shortageRowsOf(order.lines)
    const shortages = lineShortages.length > 0 ? lineShortages : fallbackShortages

    return (
        <>
            {shortages.length > 0 && (
                <Notice tone="danger" title="재고가 부족한 품목이 있어 출고할 수 없습니다">
                    <p>
                        현재고는 {order.fromWarehouseName} 값이며, 출고할 때 서버가 다시 확인합니다. 주문은 승인됨 그대로입니다. 재고를 채운 뒤
                        [현재고 다시 불러오기]를 눌러 주세요.
                    </p>
                    <div className="mt-3 overflow-hidden rounded-md border border-divider">
                        <ShortageTable rows={shortages} labels={{ requested: '출고 수량', available: '현재고' }} />
                    </div>
                    {/* 상세만 다시 받음(출고 요청은 보내지 않음). 받는 동안 잠금 */}
                    <Button variant="secondary" locked={reloading} onClick={onReload} className="mt-3">
                        현재고 다시 불러오기
                    </Button>
                </Notice>
            )}
            {/* 명세 SO-03 '담당 출고 창고(고정), 수령 지점' 두 칸. Figma의 도착 희망일, 승인자, 요청 안내는 명세에 없어 안 만듦(결정 ⑦) */}
            <Card title="발주 요약">
                <InfoGrid columns={2}>
                    {/* 소속 목록을 못 받으면 이름 대신 코드(SO-02와 같음) */}
                    <InfoCell label="수령 지점" value={branchName && branchName !== '—' ? branchName : order.branchCode} meta={order.branchCode} />
                    <InfoCell label="출고 창고 (주문에 고정)" value={order.fromWarehouseName} meta={order.fromWarehouseCode} />
                </InfoGrid>
            </Card>
            <ShipLinesCard order={order} />
        </>
    )
}

// 승인됨이 아닌 주문 — 출고가 끝났으면 결과는 상세에서, 그 밖(요청됨, 거절됨, 취소됨)은 지금 상태와 출고할 수 있는 상태를 알림
function NotShippable({ soNumber, status }: { soNumber: string; status: SalesOrderStatus }) {
    const returnToDetail = useReturnToDetail(soNumber)
    const shipped = status === 'SHIPPED' || status === 'RECEIVED'
    return (
        <StateMessage
            title={shipped ? '출고가 끝난 발주 요청입니다' : '출고할 수 없는 발주 요청입니다'}
            description={
                shipped
                    ? '출고일과 출고 담당은 발주 상세에서 볼 수 있습니다.'
                    : `지금 상태는 ${SALES_ORDER_STATUS_LABEL[status]}입니다. 출고는 승인됨 상태에서만 할 수 있습니다.`
            }
            action={
                <Button variant="secondary" onClick={returnToDetail} className="w-30">
                    발주 상세
                </Button>
            }
        />
    )
}
