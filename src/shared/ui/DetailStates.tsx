// 상세 화면의 내용 자리 상태 — 불러오는 중, 찾을 수 없음, 조회 실패. 발주 요청(SO)과 구매 주문(PO)이 같이 씀(#79).
// 문구는 화면마다 달라 쓰는 화면이 넘김
import { useNavigate } from 'react-router'
import { Button } from './Button'
import { StateMessage } from './StateMessage'

// 불러오는 중 — 카드 자리에 회색 줄(목록 CM-09와 같은 모양)
export function DetailLoading() {
    return (
        <>
            <p role="status" className="sr-only">
                불러오는 중
            </p>
            {[0, 1].map((i) => (
                <div key={i} aria-hidden className="flex flex-col gap-3 rounded-lg border border-divider bg-white px-6 py-5">
                    <div className="h-3 w-1/4 rounded-xs bg-divider" />
                    <div className="h-3 w-full rounded-xs bg-divider" />
                    <div className="h-3 w-7/8 rounded-xs bg-divider" />
                </div>
            ))}
        </>
    )
}

type DetailNotFoundProps = {
    title: string
    description: string
    list: { label: string; to: string } // 목록으로 가는 버튼 이름과 주소
}

// 없는 번호와 볼 수 없는 주문 — 있는지 숨김(공통 규칙 404)
export function DetailNotFound({ title, description, list }: DetailNotFoundProps) {
    const navigate = useNavigate()
    return (
        <StateMessage
            title={title}
            description={description}
            action={
                <Button variant="secondary" onClick={() => navigate(list.to)} className="w-30">
                    {list.label}
                </Button>
            }
        />
    )
}

// 조회 실패를 '없음'으로 보이지 않게(CM-10)
export function DetailLoadFailed({ title, onRetry }: { title: string; onRetry: () => void }) {
    return (
        <StateMessage
            tone="danger"
            title={title}
            description="데이터가 없는 것이 아니라 조회에 실패했습니다. 다시 시도해 주세요."
            action={
                <Button variant="secondary" onClick={onRetry} className="w-30">
                    다시 시도
                </Button>
            }
        />
    )
}
