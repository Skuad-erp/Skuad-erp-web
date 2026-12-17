// 처리 결과 띠 — 상세는 머리 바로 아래, 목록은 표 위에 주문 번호를 앞에 붙여(#62 설계). 띠는 주문별 복구 상태로 그림.
// 발주 요청(SO)과 구매 주문(PO)이 같이 씀(#79). 처리 이름과 무엇의 상태인지(subject: '발주', '주문')는 쓰는 화면이 넘김
// - 확인 중(CM-08): 확인이 끝나면 사라지고 결과는 토스트로(완료 또는 되지 않음)
// - 확인 못 함: 잠금을 두고 [다시 확인] — 확인 전에 같은 요청을 다시 보내지 않게
// - 처리했지만 못 받음(PR #65 리뷰 1차): 성공 토스트는 이미 떴고 화면은 옛 상태. [다시 확인]은 화면 데이터만 다시 받음, 받는 동안은 잠금
//   (disabled가 아니라 locked — 커서가 버튼에 남음)
// - 422 다른 내용으로 이미 반영됨(출고, 도착, 입고): 확인 중과 확인 못 함의 문구가 다름 — 응답은 받았고, 다시 보내면 안 되는 답이라
//   (SO-03 설계 3-6, #68). 서버는 이 뒤 주문을 스스로 끝내지 않아 확인 못 함은 관리자 확인을 안내(#118)
//   이 두 문장은 처리 이름을 넣지 않음: 이름 뒤에 '라고', '가'를 붙이면 '도착 확인'처럼 받침이 있는 이름에서 조사가 틀려서(SO-06 설계 결정 ⑩)
import { Button, Notice } from '@/shared/ui'
import type { LockView } from '../model/orderRecovery'

type RecoveryNoticeProps = {
    lock: LockView
    actionLabel: string // 처리 이름(승인, 출고 등)
    subject: string // 무엇의 상태인지 — '{subject} 상태를 다시 불러오고 있습니다'
    orderNumber?: string // 목록이면 제목 앞에 주문 번호 — 어느 주문의 띠인지
    retrying: boolean // 화면 데이터를 받는 중 — 처리했지만 못 받음의 [다시 확인]을 잠금
    onRetry: () => void
}

export function RecoveryNotice({ lock, actionLabel: label, subject, orderNumber, retrying, onRetry }: RecoveryNoticeProps) {
    const prefix = orderNumber ? `${orderNumber} ` : ''
    // 무엇을 잠그는지 — 상세는 머리 버튼, 목록은 그 줄의 메뉴('상세'만 남김)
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
