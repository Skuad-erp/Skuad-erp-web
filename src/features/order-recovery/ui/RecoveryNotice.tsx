// 처리 결과 띠(CM-08). 상세는 머리 아래, 목록은 표 위에 주문 번호를 붙여 띄움
// 422 이미 반영됨 문구는 처리 이름을 넣지 않음('도착 확인'처럼 받침 있는 이름에서 조사가 틀려서)
import { Button, Notice } from '@/shared/ui'
import type { LockView } from '../model/orderRecovery'

type RecoveryNoticeProps = {
    lock: LockView
    actionLabel: string // 처리 이름(승인, 출고 등)
    subject: string // 무엇의 상태인지('발주', '주문')
    orderNumber?: string // 목록이면 제목 앞에 붙는 주문 번호
    retrying: boolean // 화면 데이터를 받는 중이면 [다시 확인]을 잠금
    onRetry: () => void
}

export function RecoveryNotice({ lock, actionLabel: label, subject, orderNumber, retrying, onRetry }: RecoveryNoticeProps) {
    const prefix = orderNumber ? `${orderNumber} ` : ''
    // 상세는 머리 버튼, 목록은 그 줄의 메뉴를 잠금('상세'만 남김)
    const lockText = orderNumber ? "이 주문의 메뉴는 '상세'만 둡니다." : '버튼을 잠가 둡니다.'
    const retryButton = (locked: boolean) => (
        <Button variant="secondary" locked={locked} onClick={onRetry} className="mt-3 w-30">
            다시 확인
        </Button>
    )

    let notice
    if (lock.kind === 'checking') {
        notice = (
            <Notice tone="warning" title={`${prefix}처리 결과를 확인하고 있습니다`}>
                <p>
                    {lock.cause === 'applied'
                        ? `서버가 같은 처리가 다른 내용으로 이미 반영됐다고 답해 ${subject} 상태를 다시 불러오고 있습니다.`
                        : `${label} 요청의 응답을 받지 못해 ${subject} 상태를 다시 불러오고 있습니다.`}{' '}
                    확인될 때까지 {lockText}
                </p>
            </Notice>
        )
    } else if (lock.kind === 'unconfirmed') {
        notice = (
            <Notice tone="warning" title={`${prefix}처리 결과를 확인하지 못했습니다`}>
                <p>
                    {lock.cause === 'applied'
                        ? `서버는 같은 처리가 다른 내용으로 이미 반영됐다고 답했습니다. 다시 보내지 말고, [다시 확인]을 눌러도 ${subject} 상태가 바뀌지 않으면 관리자에게 확인을 요청해 주세요.`
                        : `${label} 요청이 반영됐는지 아직 모릅니다. 연결 상태를 확인한 뒤 [다시 확인]을 눌러 주세요.`}{' '}
                    확인될 때까지 {lockText}
                </p>
                {retryButton(false)}
            </Notice>
        )
    } else {
        notice = (
            <Notice tone="warning" title={`${prefix}${label}했지만 바뀐 상태를 불러오지 못했습니다`}>
                <p>
                    {orderNumber
                        ? `목록은 아직 처리 전 상태입니다. [다시 확인]을 눌러 새 목록을 받아 주세요. 받을 때까지 ${lockText}`
                        : `화면은 아직 처리 전 상태입니다. [다시 확인]을 눌러 새 상태를 받아 주세요. 받을 때까지 ${lockText}`}
                </p>
                {retryButton(retrying)}
            </Notice>
        )
    }
    return <div role="status">{notice}</div>
}
