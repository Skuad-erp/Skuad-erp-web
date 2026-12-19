// 다시 받기는 3초까지만 기다림. 받는 중에 오프라인이 되면 TanStack이 재시도를 멈춰 끝나지 않아서.
// 넘으면 다시 받기는 뒤에서 이어짐
const REFRESH_WAIT_LIMIT_MS = 3_000

// 다시 받은 결과. 실패하거나 3초를 넘으면 null
export function withinRefreshLimit<T>(refreshing: Promise<T>): Promise<T | null> {
    return new Promise((resolve) => {
        const timer = setTimeout(() => resolve(null), REFRESH_WAIT_LIMIT_MS)
        const done = (value: T | null) => {
            clearTimeout(timer)
            resolve(value)
        }
        void refreshing.then(done, () => done(null))
    })
}

// 처리 성공 뒤 기다림(모달이 닫힐 때 목록이 이미 바뀌어 있게). 다시 받기가 실패해도 처리 성공은 그대로
export function waitForRefresh(refreshing: Promise<unknown>): Promise<void> {
    return withinRefreshLimit(refreshing).then(() => undefined)
}
