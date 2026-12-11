// 앱 시작 로그인 확인 실패 — 재발급(AU-06)이 응답 없음이나 5xx로 끝나 로그인 여부를 모를 때(웹 인증 쿠키 설계 ④, 명세
// '통신 오류와 5xx는 로그인 상태를 확정하지 않고 재시도를 안내'). Figma에 없어 오류 화면(CM-01, CM-02)과 같은 배치.
// 라우터 밖에서 그려서 Link를 쓰는 ErrorView(pages/errors)는 못 씀 — app에 작은 컴포넌트 하나
import { useState } from 'react'
import { bootstrap } from '@/shared/api'
import { Button } from '@/shared/ui'

export function BootCheckFailed() {
    // 다시 확인하는 동안에도 이 화면을 두고 버튼만 처리 중으로 — boot를 pending으로 되돌리면 빈 로딩 화면이 시간 초과(10초)까지
    // 보일 수 있어서. 성공하거나 401, 403이면 boot가 done이 되어 App이 라우터로 바꾸고, 또 실패하면 버튼만 다시 눌림
    const [retrying, setRetrying] = useState(false)
    const retry = async () => {
        setRetrying(true)
        await bootstrap() // 던지지 않음 — 결과는 boot에 남김
        setRetrying(false)
    }
    return (
        <main className="flex flex-col items-start px-8 pt-75">
            <h1 className="text-heading">로그인 상태를 확인하지 못했습니다</h1>
            <p className="mt-4.75 text-body text-text-secondary">연결 상태를 확인한 뒤 다시 시도해 주세요.</p>
            <Button pending={retrying} onClick={() => void retry()} className="mt-7.5 w-35">
                다시 시도
            </Button>
        </main>
    )
}
