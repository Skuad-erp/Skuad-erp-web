import axios from 'axios'
import { env } from '@/shared/config'
import { tokenStore, useAuthStore } from '@/shared/auth'
import type { AuthResult } from './auth' // 타입만 — 실행 때는 auth.ts를 불러오지 않아 순환 import가 아님

// 서버 공통 응답 형식 (User/Auth 상세 명세 '공통 응답')
type ApiEnvelope<T> = {
    success: boolean
    data: T
    error: { code: string; message: string; details?: unknown } | null
}

// 목록 응답의 data — 모든 서비스 공통(백엔드 '공통 API 응답 규격'). 범위 밖 페이지면 items만 빈 배열, 건수 · 페이지 수는 그대로
export type PageData<T> = {
    items: T[]
    totalCount: number
    totalPages: number
}

// 화면이 받는 실패는 전부 이 모양 하나
export class ApiError extends Error {
    readonly status: number // HTTP 상태. 응답이 아예 없으면 0
    readonly code: string // 동작 분기용 (서버 error.code)
    readonly details: unknown // VALIDATION_ERROR면 { 필드명: 메시지 }, STOCK_INSUFFICIENT면 { items: [...] }

    constructor(status: number, code: string, message: string, details?: unknown) {
        super(message) // 문구는 서버 error.message 그대로
        this.name = 'ApiError'
        this.status = status
        this.code = code
        this.details = details
    }
}

// axios 오류 → ApiError. 원래 오류(config)는 담지 않는다 — 토큰 · 비밀번호가 들어 있음
function toApiError(error: unknown): unknown {
    // 취소(화면을 떠나 TanStack Query가 요청을 끊음)는 실패가 아님 — 그대로 넘김
    // CanceledError도 AxiosError를 상속하므로 isAxiosError보다 먼저 거른다
    if (axios.isCancel(error)) return error
    if (!axios.isAxiosError(error)) return error // axios 밖의 오류(코드 버그 등)는 건드리지 않음

    const { response } = error
    if (!response) {
        // 연결 실패 · 시간 초과 — 서버가 처리했는지 알 수 없음(조회는 CM-10, 처리 요청은 CM-08)
        return new ApiError(0, 'NETWORK_ERROR', '서버에 연결하지 못했습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요.')
    }

    // 공통 형식이 아닌 응답(예: 프록시의 HTML 오류 페이지)이면 기본 문구
    const body = response.data as Partial<ApiEnvelope<unknown>> | null | undefined
    const serverError = body?.error
    return new ApiError(
        response.status,
        serverError?.code ?? 'UNKNOWN_ERROR',
        serverError?.message ?? '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.',
        serverError?.details,
    )
}

export const http = axios.create({
    baseURL: env.apiBaseUrl,
    // 가정: 명세에 프론트 시간 제한이 없음. Gateway가 서비스 시간 초과(COM-06 연결 3초 + 읽기 5초)를
    // 503으로 먼저 알려 줄 여유를 두고 10초. 확인 대기(handoff 7장)
    timeout: 10_000,
    headers: { Accept: 'application/json' },
    withCredentials: false, // 기본값이지만 명시 — 쿠키 인증 안 씀(Gateway CORS credentials false)
    // 배열 파라미터는 같은 이름을 되풀이(warehouseCodes=A&warehouseCodes=B). axios 기본은 warehouseCodes[]=A라
    // Spring의 List<...> 파라미터가 받지 못함(Procurement 목록 요청 statuses 확인, 12/7)
    paramsSerializer: { indexes: null },
})

// 요청마다 메모리의 Access 토큰을 붙인다
http.interceptors.request.use((config) => {
    const accessToken = tokenStore.getAccess()
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
    config._generation = tokenStore.getGeneration() // 보낼 때의 로그인 세대 — 아래 401 처리에서 봄
    return config
})

declare module 'axios' {
    interface InternalAxiosRequestConfig {
        _retried?: boolean // 401로 한 번 다시 보낸 요청 — 또 401이면 재발급을 되풀이하지 않음
        _generation?: number // 보낼 때의 로그인 세대 번호
    }
}

// 로그인 · 재발급은 Access 없이 부르는 공개 API — 401이 와도 자동 재발급하지 않음(명세)
const PUBLIC_AUTH = ['/api/auth/login', '/api/auth/refresh']

// 세션이 이미 끝나 재발급할 수 없을 때 원래 요청을 실패시키는 오류(화면 이동은 RequireAuth가 함)
const sessionGone = () =>
    new ApiError(401, 'AUTH_REFRESH_TOKEN_INVALID', '로그인이 만료되었습니다. 다시 로그인해 주세요.')

// 토큰 재발급(AU-02). 인터셉터가 부르므로 auth.ts가 아니라 여기 둠(auth.ts는 이미 http.ts를 import — 순환 방지).
// 앱 시작 재발급(auth.ts의 bootstrap)도 이 함수를 씀 — 같은 세그먼트 안에서만 쓰니 index.ts로는 내보내지 않음
export async function reissueTokens(): Promise<void> {
    // retried: 보내는 사이 다른 탭이 저장소 Refresh를 바꿔서(응답이 401이든 성공이든) 새 Refresh로 한 번 더 보낸 것인지
    const run = async (retried = false): Promise<void> => {
        const generation = tokenStore.getGeneration()
        // 잠금을 기다리는 사이 다른 탭이 바꿨을 수 있어 잠금 안에서 읽음
        const refreshToken = tokenStore.getRefresh()
        const { user, endSession } = useAuthStore.getState()
        // ① 저장소가 비었음 = 이 탭이나 다른 탭에서 로그아웃
        // ② 주인이 이 탭의 사용자와 다름 = 다른 탭에서 로그아웃한 뒤 다른 사람이 로그인 — 그 사람의 Refresh로
        //    재발급하면 이 탭이 그 사람으로 바뀌고 원래 요청도 그 사람 이름으로 다시 나감(앱 시작 때는 user가 없어 안 봄)
        // → 이 탭이 아직 로그인 중이면 함께 로그아웃(문구 없음). 다른 사람의 Refresh는 endSession이 남김
        if (!refreshToken || (user && !tokenStore.heldBy(user.employeeNumber))) {
            if (user) endSession({ reason: 'logout' })
            throw sessionGone()
        }
        // 요청만 try로 감쌈 — 아래 검사에서 던지는 sessionGone(401)이 catch의 만료 처리에 걸리면 저장소의 새 Refresh까지 지워서
        let result: AuthResult
        try {
            result = (await http.post<AuthResult>('/api/auth/refresh', { refreshToken })).data
        } catch (error) {
            // 보내는 사이 다른 탭이 저장소 Refresh를 바꿈(비밀번호 변경 · 로그인 — 재발급 잠금 밖에서 씀). 이 401은 서버가 이미 지운
            // 이전 Refresh 때문이라, 여기서 세션을 끝내면 새 Refresh까지 지워 그 탭도 로그아웃됨 → 새 Refresh로 한 번만 다시
            // (주인 사번 검사도 다시 거침 — 다른 사람으로 바뀌었으면 위에서 함께 로그아웃, PR #11 리뷰 3차)
            if (
                !retried &&
                error instanceof ApiError &&
                error.status === 401 &&
                generation === tokenStore.getGeneration() &&
                tokenStore.getRefresh() !== refreshToken
            ) {
                return run(true)
            }
            // 그사이 세션이 이미 끝났으면(로그아웃 등) 그 이유를 덮어쓰지 않음
            if (generation === tokenStore.getGeneration() && error instanceof ApiError) {
                if (error.status === 401) endSession({ reason: 'expired', message: error.message })
                else if (error.code === 'AUTH_ACCOUNT_SUSPENDED') endSession({ reason: 'suspended', message: error.message })
            }
            throw error // 응답 없음 · 5xx는 로그인 유지 — 원래 요청만 실패(CM-10 · CM-08)
        }
        // 그사이 이 탭에서 로그아웃함 — 늦게 온 응답으로 로그인을 되살리지 않음(AU-03)
        if (generation !== tokenStore.getGeneration()) throw sessionGone()
        // 보내는 사이 다른 탭이 저장소 Refresh를 바꿈 — 성공이어도 쓰지 않음. 서버가 이 재발급을 먼저, 다른 탭의 비밀번호 변경을 뒤에
        // 처리했으면 이 응답의 Refresh는 이미 지워진 세션 것이라, 저장하면 새 Refresh를 무효인 값으로 덮음(PR #11 리뷰 4차).
        // 401과 같은 규칙 — 새 Refresh로 한 번만 다시. 다시 보낸 뒤에도 또 바뀌었으면 원래 요청만 실패(로그아웃 안 함, 끝없이 돌지 않게)
        if (tokenStore.getRefresh() !== refreshToken) {
            if (!retried) return run(true)
            throw sessionGone()
        }
        tokenStore.save(result)
        useAuthStore.getState().setUser(result.user) // 권한 · 상태가 바뀌었을 수 있어 user도 새 값으로
    }
    // 탭 사이에서도 한 번에 하나(Refresh는 한 번만 쓸 수 있음). Web Locks가 없는 http://IP 접속이면 잠금 없이
    // run을 그대로 넘기면 잠금 객체가 첫 인자(retried)로 들어가서 감쌈
    await (navigator.locks ? navigator.locks.request('skuad-token-reissue', () => run()) : run())
}

// 동시에 난 401들이 함께 기다리는 재발급 하나
let refreshing: Promise<void> | null = null

http.interceptors.response.use(
    (response) => {
        // { success, data, error }를 벗겨 data만 남긴다 → 부르는 쪽은 res.data가 곧 업무 데이터
        response.data = (response.data as ApiEnvelope<unknown>).data
        return response
    },
    async (error: unknown) => {
        // 401 → 재발급 한 번 뒤 같은 요청을 다시 보냄. 공개 API와 이미 다시 보낸 요청은 제외(무한 반복 방지)
        if (
            axios.isAxiosError(error) &&
            error.response?.status === 401 &&
            error.config &&
            !error.config._retried &&
            !PUBLIC_AUTH.includes(error.config.url ?? '')
        ) {
            const { config } = error
            // 보낸 뒤 이 탭에서 세션이 끝났음(로그아웃 · 만료 — 그 뒤 다른 사람이 로그인했을 수도) → 지금 세션의 토큰으로
            // 다시 보내지 않고 실패로 끝냄. 재발급 때가 아니라 보낼 때의 번호로 봐야 늦게 온 401을 가려낼 수 있음
            if (config._generation !== tokenStore.getGeneration()) throw toApiError(error)
            config._retried = true
            refreshing ??= reissueTokens().finally(() => {
                refreshing = null
            })
            await refreshing // 재발급이 실패하면 그 오류가 원래 요청의 실패가 됨
            return http(config) // 새 Access는 위 요청 인터셉터가 붙임
        }
        const apiError = toApiError(error)
        // 아래 403 두 가지는 보호 API이고, 보낸 뒤 이 탭의 세션이 그대로일 때만 — 늦게 온 응답이 새 세션을 바꾸지 않게.
        // 로그인 · 재발급의 403은 각자 처리(로그인 화면 · reissueTokens)
        const sameSession =
            axios.isAxiosError(error) &&
            !!error.config &&
            !PUBLIC_AUTH.includes(error.config.url ?? '') &&
            error.config._generation === tokenStore.getGeneration()
        // 취소 · 코드 버그는 ApiError가 아니라 그대로 넘어옴
        if (apiError instanceof ApiError && sameSession) {
            if (apiError.code === 'AUTH_ACCOUNT_SUSPENDED') {
                // 정지 — 재발급 · 재요청 없이 인증 정보를 지우고 로그인 화면에 서버 문구(화면 명세 공통 레이아웃 오류 처리)
                useAuthStore.getState().endSession({ reason: 'suspended', message: apiError.message })
            } else if (apiError.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') {
                // 비밀번호 변경 필요 — 서버는 이 사용자를 PENDING으로 봄(이 탭의 user가 오래됨). 인증 정보 유지 · 재발급 안 함
                // (User/Auth 상세 명세 '프론트 인증 오류 처리'). 인터셉터는 라우터를 부르지 않고 user만 PENDING으로 바꿈
                // → RequireAuth가 /password/change(강제 모드)로 보냄. 사번이 같아 서버 데이터 캐시는 비우지 않음
                const { user, setUser } = useAuthStore.getState()
                if (user) setUser({ ...user, status: 'PENDING', passwordChangeRequired: true })
            }
            // 그 밖의 403(권한 없음)은 화면 몫 — 조회는 app/queryClient가 라우트 에러 화면(CM-01)으로 던지고,
            // 처리 요청은 서버 문구 토스트 + 재조회(설계 5장)
        }
        throw apiError
    },
)
