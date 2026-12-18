import axios, { type AxiosRequestConfig } from 'axios'
import { env } from '@/shared/config'
import { tokenStore, useAuthStore } from '@/shared/auth'
import type { AuthResult } from './auth' // 타입만 가져와 순환 import가 아님

// 서버 공통 응답 형식
type ApiEnvelope<T> = {
    success: boolean
    data: T
    error: { code: string; message: string; details?: unknown } | null
}

// 목록 응답의 data. 범위 밖 페이지면 items만 빈 배열이고 건수와 페이지 수는 그대로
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

// 503이어도 반영 안 된 것이 확실한 코드(Gateway가 서비스로 넘기기 전에 막음).
// GATEWAY_SERVICE_UNAVAILABLE은 서비스 시간 초과도 섞여 있어 넣지 않음
const NOT_APPLIED_503: readonly string[] = ['AUTH_SESSION_SERVICE_UNAVAILABLE']

// 결과를 모르는 실패: 응답 없음(status 0)과 503. notApplied는 처리마다 더 뺄 503 코드
export const isOutcomeUnknown = (error: unknown, notApplied: readonly string[] = []) =>
    error instanceof ApiError &&
    (error.status === 0 || (error.status === 503 && !NOT_APPLIED_503.includes(error.code) && !notApplied.includes(error.code)))

// axios 오류 → ApiError. 원래 오류(config)는 토큰, 비밀번호가 들어 있어 담지 않음
function toApiError(error: unknown): unknown {
    // 취소는 실패가 아니라 그대로 넘김. CanceledError도 AxiosError라 먼저 거름
    if (axios.isCancel(error)) return error
    if (!axios.isAxiosError(error)) return error // axios 밖의 오류(코드 버그 등)는 건드리지 않음

    const { response } = error
    if (!response) {
        // 연결 실패, 시간 초과: 서버가 처리했는지 알 수 없음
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
    // TODO: 서버 확정 전 가정. Gateway 시간 초과(연결 3초 + 읽기 5초) 503을 먼저 받을 여유로 10초
    timeout: 10_000,
    headers: { Accept: 'application/json' },
    withCredentials: false, // 쿠키는 웹 인증 요청에만 실음(WEB_AUTH)
    // 배열은 같은 이름을 되풀이(a=1&a=2). axios 기본 a[]=1은 Spring List 파라미터가 못 받음
    paramsSerializer: { indexes: null },
})

// 요청마다 메모리의 Access 토큰을 붙인다
http.interceptors.request.use((config) => {
    const accessToken = tokenStore.getAccess()
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
    config._generation = tokenStore.getGeneration() // 보낼 때의 로그인 세대(401 처리에서 봄)
    return config
})

declare module 'axios' {
    interface InternalAxiosRequestConfig {
        _retried?: boolean // 401로 한 번 다시 보낸 요청
        _generation?: number // 보낼 때의 로그인 세대 번호
    }
}

// 웹 인증 요청(로그인, 재발급, 로그아웃, 비밀번호 변경)에만 붙임. X-Client가 없으면 서버가 400.
// 기본값에 넣으면 모든 요청이 쿠키 포함이 되어 CORS 조건이 넓어짐
export const WEB_AUTH: AxiosRequestConfig = { headers: { 'X-Client': 'web' }, withCredentials: true }

// 로그인, 재발급은 공개 API라 401이어도 재발급하지 않음
const PUBLIC_AUTH = ['/api/auth/web/login', '/api/auth/web/refresh']

// 세션이 이미 끝나 재발급할 수 없을 때 원래 요청을 실패시키는 오류(화면 이동은 RequireAuth가 함)
const sessionGone = () =>
    new ApiError(401, 'AUTH_REFRESH_TOKEN_INVALID', '로그인이 만료되었습니다. 다시 로그인해 주세요.')

const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401

// 토큰 재발급. Refresh 쿠키는 브라우저가 붙임. 인터셉터가 부르므로 순환 import를 피해 auth.ts가 아니라 여기 둠
export async function reissueTokens(): Promise<void> {
    const run = async (): Promise<void> => {
        const generation = tokenStore.getGeneration()
        const send = () => http.post<AuthResult>('/api/auth/web/refresh', undefined, WEB_AUTH).then((res) => res.data)
        let result: AuthResult
        try {
            try {
                result = await send()
            } catch (error) {
                // 401이면 한 번 더(다른 탭이 먼저 쿠키를 바꿨을 수 있음). 그사이 이 탭 세션이 끝났으면 보내지 않음
                if (!isUnauthorized(error) || generation !== tokenStore.getGeneration()) throw error
                result = await send()
            }
        } catch (error) {
            // 그사이 세션이 이미 끝났으면(로그아웃 등) 그 이유를 덮어쓰지 않음
            if (generation === tokenStore.getGeneration() && error instanceof ApiError) {
                const { user, endSession } = useAuthStore.getState()
                // 두 번째 401이면 로그인 정보만 지움. 앱 시작(user 없음)이면 처음 온 사람과 구분이 안 돼 만료 문구 없이
                if (error.status === 401) {
                    if (user) endSession({ reason: 'expired', message: error.message })
                } else if (error.code === 'AUTH_ACCOUNT_SUSPENDED') {
                    endSession({ reason: 'suspended', message: error.message })
                }
            }
            throw error // 응답 없음, 5xx는 로그인을 유지하고 원래 요청만 실패
        }
        // 그사이 로그아웃했으면 늦게 온 응답으로 로그인을 되살리지 않음
        if (generation !== tokenStore.getGeneration()) throw sessionGone()
        const { user, endSession, setUser } = useAuthStore.getState()
        // 쿠키는 다른 탭에서 마지막에 로그인한 사람 것일 수 있음. 사번이 다르면 응답을 버리고 이 탭만 로그아웃
        // (쿠키가 이제 그 사람 것이라 서버 로그아웃은 부르지 않음)
        if (user && user.employeeNumber !== result.user.employeeNumber) {
            endSession({ reason: 'logout' })
            throw sessionGone()
        }
        tokenStore.save(result)
        setUser(result.user) // 권한, 상태가 바뀌었을 수 있어 user도 새 값으로
    }
    // 탭 사이에서도 한 번에 하나: 두 탭이 같은 쿠키로 겹쳐 재발급하면 하나는 401이라서.
    // Web Locks가 없는 http://IP 접속이면 잠금 없이 보냄
    await (navigator.locks ? navigator.locks.request('skuad-token-reissue', run) : run())
}

// 동시에 난 401들이 함께 기다리는 재발급 하나
let refreshing: Promise<void> | null = null

http.interceptors.response.use(
    (response) => {
        // { success, data, error }를 벗겨 data만 남김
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
            // 보낸 뒤 세션이 바뀌었으면 지금 토큰으로 다시 보내지 않음. 보낼 때 번호로 봐야 늦게 온 401을 가려냄
            if (config._generation !== tokenStore.getGeneration()) throw toApiError(error)
            config._retried = true
            refreshing ??= reissueTokens().finally(() => {
                refreshing = null
            })
            await refreshing // 재발급이 실패하면 그 오류가 원래 요청의 실패가 됨
            return http(config) // 새 Access는 위 요청 인터셉터가 붙임
        }
        const apiError = toApiError(error)
        // 아래 403 처리는 보낸 뒤 세션이 그대로일 때만(늦게 온 응답이 새 세션을 바꾸지 않게). 로그인, 재발급 403은 각자 처리
        const sameSession =
            axios.isAxiosError(error) &&
            !!error.config &&
            !PUBLIC_AUTH.includes(error.config.url ?? '') &&
            error.config._generation === tokenStore.getGeneration()
        // 취소, 코드 버그는 ApiError가 아니라 그대로 넘어옴
        if (apiError instanceof ApiError && sameSession) {
            if (apiError.code === 'AUTH_ACCOUNT_SUSPENDED') {
                // 정지: 재발급 없이 인증 정보를 지우고 로그인 화면에 서버 문구
                useAuthStore.getState().endSession({ reason: 'suspended', message: apiError.message })
            } else if (apiError.code === 'AUTH_PASSWORD_CHANGE_REQUIRED') {
                // 비밀번호 변경 필요: user만 PENDING으로 바꾸면 RequireAuth가 /password/change로 보냄
                const { user, setUser } = useAuthStore.getState()
                if (user) setUser({ ...user, status: 'PENDING', passwordChangeRequired: true })
            }
            // 그 밖의 403은 화면 몫
        }
        throw apiError
    },
)
