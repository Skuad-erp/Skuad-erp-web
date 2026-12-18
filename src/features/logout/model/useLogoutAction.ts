// 로그아웃과 실패 안내(AU-03). 계정 블록과 강제 비밀번호 변경 화면이 같이 씀
import { useLogout } from '@/shared/api'
import { tokenStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'

// 문구는 백엔드 명세에 맞춤
const LOGOUT_FAILED = '로그아웃하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.'

export function useLogoutAction() {
    const { logout } = useLogout() // 요청 중에 또 부르면 무시함
    const showToast = useToast()

    const requestLogout = () => {
        // 세대 번호는 세션이 끝날 때마다 올라감. 같으면 아직 이 세션
        const generation = tokenStore.getGeneration()
        const sameSession = () => tokenStore.getGeneration() === generation
        logout({
            onError: () => {
                // 세션이 이미 끝났으면(만료, 정지) 로그인 화면이 이유를 안내해 토스트 없음
                if (!sameSession()) return
                // 로그인이 남아 있으면 실패 안내와 다시 시도
                // 토스트가 떠 있는 동안 세션이 바뀌었으면 새 세션을 로그아웃시키지 않게 다시 봄
                showToast({
                    message: LOGOUT_FAILED,
                    action: {
                        label: '다시 시도',
                        onClick: () => {
                            if (sameSession()) requestLogout()
                        },
                    },
                })
            },
        })
    }

    return requestLogout
}
