// 로그아웃 + 실패 안내(AU-03) — 계정 블록(app/layout)과 강제 비밀번호 변경(AU-02 로그아웃 링크)이 같이 씀.
// 두 곳이 쓰게 되어 features로 뺌(FSD 2.1 — 재사용이 확인될 때 추가). 요청은 shared/api의 useLogout
import { useLogout } from '@/shared/api'
import { tokenStore } from '@/shared/auth'
import { useToast } from '@/shared/ui'

// AU-03 문구 — 화면 명세 · Figma 메모의 짧은 문구 대신 백엔드 명세로 통일(12/3)
const LOGOUT_FAILED = '로그아웃하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.'

export function useLogoutAction() {
    const { logout } = useLogout() // 요청 중에 또 부르면 무시함(토스트의 '다시 시도' 포함)
    const showToast = useToast()

    const requestLogout = () => {
        // 이 요청을 보낸 세션. 세대 번호는 세션이 끝날 때마다 올라감(endSession) — 같으면 아직 이 세션
        const generation = tokenStore.getGeneration()
        const sameSession = () => tokenStore.getGeneration() === generation
        logout({
            onError: () => {
                // 재발급까지 실패해 세션이 이미 끝났으면(만료 · 정지) 로그인 화면이 이유를 안내 — 토스트 없음
                if (!sameSession()) return
                // 로그인이 남아 있음(응답 없음 · 시간 초과 · 5xx 등) — 인증 정보는 그대로, 실패 안내 + 다시 시도.
                // 토스트는 5초 남아 있음 — 그사이 세션이 바뀌었으면(다른 사람 로그인 등) 새 세션을 로그아웃시키지 않게 다시 봄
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
