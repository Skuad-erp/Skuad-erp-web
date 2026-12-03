// 폼 검증 스키마 — 설계 7장. 화면 검증은 빨리 알려 주기 위한 것이고 최종 판단은 서버
import { z } from 'zod'

// 백엔드 비밀번호 한도가 글자 수가 아니라 UTF-8 바이트 — 한글은 1자 3바이트
const utf8Bytes = (v: string) => new TextEncoder().encode(v).length

// AU-01 로그인 — 필수 · 64자 · 72바이트만(새 비밀번호 규칙은 안 봄)
// 칸 이름 = API 필드 이름 → 서버 details 키를 그대로 setError
export const loginSchema = z.object({
    employeeNumber: z.string().trim().min(1, '사번을 입력해 주세요'), // 공백을 지운 뒤 검사 · 전송
    password: z
        .string()
        .min(1, '비밀번호를 입력해 주세요') // 원문 유지 — 공백도 비밀번호 글자
        .max(64, '64자 이하로 입력해 주세요')
        .refine((v) => utf8Bytes(v) <= 72, '비밀번호는 UTF-8 기준 72바이트 이하여야 합니다.'),
})

export type LoginForm = z.infer<typeof loginSchema>
