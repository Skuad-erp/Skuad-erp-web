// 사용자 — 지금은 본인 정보(US-01)만. 사용자 관리(US-02~)는 그 화면을 만들 때 여기에 더함
import { useQuery } from '@tanstack/react-query'
import type { Role } from '@/shared/lib'
import { http } from './http'

// 사용자 상세 — US-01 본인 정보 · US-03 상세 · US-05 수정 공통 (User/Auth 상세 명세 '사용자 상세의 data')
export type UserDetail = {
    employeeNumber: string // 사번
    name: string // 이름
    position: string | null // 직급 — 없으면 null
    role: Role // 권한 5종
    tenancyType: 'HQ' | 'BRANCH'
    tenancyCode: string // 소속 코드 — 이름은 소속 목록으로 바꿔 표시
    status: 'PENDING' | 'ACTIVE' | 'SUSPENDED'
    createdAt: string // 가입일 yyyy-MM-dd (서울)
    lastLoginAt: string | null // 마지막 로그인 yyyy-MM-dd HH:mm (서울)
    passwordChangedAt: string | null // 마지막 비밀번호 변경일 yyyy-MM-dd
    passwordChangeRequired: boolean
}

// 쿼리 키 — [도메인, 종류, 조건]. 비밀번호 변경(AU-02)이 me를 무효화해야 해서 밖으로 내보냄
export const userKeys = {
    me: ['users', 'me'] as const,
}

export const usersApi = {
    // signal: 화면을 떠나면 TanStack Query가 요청을 끊음(http.ts가 취소는 실패로 바꾸지 않음)
    me: (signal?: AbortSignal) => http.get<UserDetail>('/api/users/me', { signal }).then((res) => res.data),
}

// 본인 정보 — ACTIVE만 부를 수 있음(PENDING은 403). PENDING은 가드가 /password/change로 보내 여기까지 오지 않음
export function useMe() {
    return useQuery({ queryKey: userKeys.me, queryFn: ({ signal }) => usersApi.me(signal) })
}
