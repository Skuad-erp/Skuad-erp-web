// 처리 성공 뒤 다시 받기를 3초까지만 기다림(모달이 닫힐 때 목록이 이미 바뀌어 있게).
// 받는 중에 오프라인이 되면 TanStack이 재시도를 멈춰 끝나지 않아서 상한을 둠. 넘으면 다시 받기는 뒤에서 이어짐
const REFRESH_WAIT_LIMIT_MS = 3_000

export function waitForRefresh(refreshing: Promise<unknown>): Promise<void> {
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, REFRESH_WAIT_LIMIT_MS)
        // 다시 받기가 실패해도 처리 성공은 그대로
        void refreshing
            .catch(() => undefined)
            .then(() => {
                clearTimeout(timer)
                resolve()
            })
    })
}
