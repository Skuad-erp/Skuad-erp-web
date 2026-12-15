// 처리 성공 뒤 다시 받기(무효화)를 기다리되 상한까지만(PR #105 리뷰).
// 기다리는 이유: 모달이 닫힐 때 목록과 상세가 이미 바뀌어 있게.
// 상한을 두는 이유: 다시 받기가 한 번 실패한 뒤 재시도 전에 브라우저가 오프라인이 되면 TanStack Query는 연결될 때까지 재시도를
// 멈추고, 그 약속을 기다리는 처리(mutateAsync)도 끝나지 않음. 저장은 됐는데 모달이 '저장 중…'으로 잠기고 닫기도 막히며,
// 자동 발급 임시 비밀번호도 연결될 때까지 못 보임(그사이 새로고침하면 잃음).
// 무효화하는 순간 이미 오프라인이면 TanStack이 기다리지 않고 바로 끝내므로, 이 상한은 '받는 중에 끊긴' 경우를 위한 것.
// 상한이 지나면 처리 결과를 먼저 넘기고 다시 받기는 뒤에서 이어짐(연결되면 마저 받음)
const REFRESH_WAIT_LIMIT_MS = 3_000

export function waitForRefresh(refreshing: Promise<unknown>): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, REFRESH_WAIT_LIMIT_MS)
        // 다시 받기가 실패해도 처리 성공은 그대로(무효화는 원래 실패를 던지지 않지만, 던져도 저장 성공이 실패로 바뀌지 않게)
        void refreshing
            .catch(() => undefined)
            .then(() => {
                clearTimeout(timer)
                resolve()
            })
    })
}
