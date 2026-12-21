// 결과를 모르는 발주의 띠. 상세에서 보낸 처리도 같은 잠금을 봐서 ⋮가 없는 본사 목록에도 둠
import { RecoveryNotice } from '@/features/order-recovery'
import type { SalesOrderRecovery } from '../model/orderRecovery'
import { ACTION_LABEL } from '../model/salesOrderActions'

type Props = {
    recovery: SalesOrderRecovery
    retrying: boolean // 목록을 다시 받는 중
}

export function OrderRecoveryNotices({ recovery, retrying }: Props) {
    if (recovery.notices.length === 0) return null
    // 띠가 여러 개면 높이를 막고 띠 영역 안에서 스크롤함. 막지 않으면 표만 줄어 페이지 전체가 스크롤됨
    return (
        <div className="flex max-h-48 shrink-0 flex-col gap-2 overflow-y-auto">
            {recovery.notices.map(({ orderNumber, lock }) => (
                <RecoveryNotice
                    key={orderNumber}
                    lock={lock}
                    actionLabel={ACTION_LABEL[lock.action]}
                    subject="발주"
                    orderNumber={orderNumber}
                    retrying={retrying}
                    onRetry={() => recovery.retry(orderNumber)}
                />
            ))}
        </div>
    )
}
