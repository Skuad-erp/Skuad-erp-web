import { authHandlers } from './auth'
import { tenanciesHandlers } from './tenancies'
import { usersHandlers } from './users'

// 도메인별 핸들러 — 실제 서버가 준비된 도메인은 여기서 빼면 그 요청은 실제 서버로 간다(onUnhandledFrame: 'bypass')
export const handlers = [...authHandlers, ...usersHandlers, ...tenanciesHandlers]
