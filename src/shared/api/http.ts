import axios from 'axios'
import { env } from '@/shared/config'
import { tokenStore } from '@/shared/auth'

// 서버 공통 응답 형식 (User/Auth 상세 명세 '공통 응답')
type ApiEnvelope<T> = {
    success: boolean
    data: T
    error: { code: string; message: string; details?: unknown } | null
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
})

// 요청마다 메모리의 Access 토큰을 붙인다
http.interceptors.request.use((config) => {
    const accessToken = tokenStore.getAccess()
    if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`
    return config
})

http.interceptors.response.use(
    (response) => {
        // { success, data, error }를 벗겨 data만 남긴다 → 부르는 쪽은 res.data가 곧 업무 데이터
        response.data = (response.data as ApiEnvelope<unknown>).data
        return response
    },
    // 3단계에서 401 재발급 · 403 정지 · 403 비밀번호 변경 처리를 이 앞에 추가
    (error: unknown) => Promise.reject(toApiError(error)),
)
