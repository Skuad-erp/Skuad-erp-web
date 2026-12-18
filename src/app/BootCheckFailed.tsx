// 앱 시작 재발급이 응답 없음이나 5xx로 끝나 로그인 여부를 모를 때 보여 주는 화면
// 라우터 밖이라 Link를 쓰는 ErrorView는 못 씀
import { useState } from 'react'
import { bootstrap } from '@/shared/api'
import { Button } from '@/shared/ui'

export function BootCheckFailed() {
    // 다시 확인하는 동안 버튼만 처리 중으로. boot를 pending으로 되돌리면 빈 로딩 화면이 10초까지 보일 수 있어서
    const [retrying, setRetrying] = useState(false)
    const retry = async () => {
        setRetrying(true)
        await bootstrap() // 던지지 않음, 결과는 boot에 남김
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
