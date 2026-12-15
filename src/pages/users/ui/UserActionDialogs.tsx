// 정지, 정지 해제, 비밀번호 초기화(US-06~08)의 확인 모달과 초기화 뒤 임시 비밀번호 모달. US-01 행 메뉴와 US-03 패널이 같이 씀(설계 2장).
// 성공은 토스트(초기화는 임시 비밀번호 모달), 실패는 오류 코드와 상관없이 서버 문구 토스트(12/2). 다시 받기는 훅이 성공, 실패 모두 함.
// 낙관적 업데이트 없음: 해제 뒤 상태는 서버가 정해서(US-07) 화면은 응답 뒤 다시 받은 상태만 그림
import { useState } from 'react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { useResetUserPassword, useResumeUser, useSuspendUser, type ApiError } from '@/shared/api'
import { ConfirmModal, useToast } from '@/shared/ui'
import { USER_STATUS_VIEW } from '../model/userList'
import { TemporaryPasswordModal } from './TemporaryPasswordModal'

export type UserActionKind = 'suspend' | 'resume' | 'reset'
// 무엇을 누구에게. 이름은 확인 모달과 토스트 글자용(누른 곳의 값: 목록 줄 또는 상세)
export type UserAction = { kind: UserActionKind; employeeNumber: string; name: string }

// 확인 모달 문구(설계 2장). 되돌릴 수 없는 초기화(옛 비밀번호가 사라짐)와 바로 로그아웃되는 정지는 빨강 채움, 해제는 주 버튼(ConfirmModal 규칙)
const CONFIRM: Record<UserActionKind, { title: string; result: string; confirmLabel: string; tone: 'primary' | 'danger' }> = {
    suspend: {
        title: '사용자 정지',
        result: '정지하면 바로 로그아웃되고, 해제할 때까지 로그인할 수 없습니다.',
        confirmLabel: '정지',
        tone: 'danger',
    },
    resume: {
        title: '정지 해제',
        result: '해제한 뒤 다시 로그인해야 합니다. 비밀번호 변경이 남았으면 변경 대기가 됩니다.',
        confirmLabel: '정지 해제',
        tone: 'primary',
    },
    reset: {
        title: '비밀번호 초기화',
        result: '새 임시 비밀번호가 발급되고 바로 로그아웃됩니다. 임시 비밀번호는 한 번만 보여 줍니다.',
        confirmLabel: '초기화',
        tone: 'danger',
    },
}

// 결과를 모를 때(응답 없음, 503). 정지와 해제는 같은 상태면 그대로 200이라(US-06, 07) 다시 해도 같아서 결과 확인 잠금(CM-08) 없이 안내만
// (창고, 공급사 활성 변경과 같음). 초기화는 응답을 잃으면 임시 비밀번호를 알 길이 없어 다시 초기화하는 것이 명세의 길(US-08)
const UNKNOWN_OUTCOME: Record<UserActionKind, string> = {
    suspend: '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.',
    resume: '처리 결과를 확인하지 못했습니다. 목록에서 상태를 확인해 주세요.',
    reset: '처리 결과를 확인하지 못했습니다. 임시 비밀번호를 받지 못했으니 비밀번호를 다시 초기화해 주세요.',
}

type IssuedPassword = { open: boolean; target: string; temporaryPassword: string; note?: string }
const CLOSED: IssuedPassword = { open: false, target: '', temporaryPassword: '' }

type UserActionDialogsProps = {
    action: UserAction | null // null이면 확인 모달 닫힘
    onClose: () => void // 확인 모달 닫기(돌아가기, 처리 끝)
}

export function UserActionDialogs({ action, onClose }: UserActionDialogsProps) {
    const showToast = useToast()
    const suspendUser = useSuspendUser()
    const resumeUser = useResumeUser()
    const resetPassword = useResetUserPassword()
    const requests = { suspend: suspendUser, resume: resumeUser, reset: resetPassword }

    // 초기화 응답의 임시 비밀번호는 이 상태 하나에만 둠(설계 2장). 닫으면 값을 비우고 모달은 남겨 둠(닫힐 때 커서가 돌아가게, 다른 모달과 같음)
    const [issued, setIssued] = useState<IssuedPassword>(CLOSED)

    // 결과는 mutateAsync의 약속으로 받음(그사이 로그인한 사람이 바뀌었으면 버림, 창고와 같음). 성공이든 실패든 확인 모달은 닫고 알림
    // (열린 동안은 토스트가 dim 아래에 가려짐)
    const settle = <R,>(kind: UserActionKind, request: Promise<R>, onSuccess: (result: R) => void) => {
        const session = sessionGeneration()
        void request.then(
            (result) => {
                if (sessionGeneration() !== session) return
                onClose()
                onSuccess(result)
            },
            (error: unknown) => {
                if (sessionGeneration() !== session) return
                onClose()
                const failure = failureOf(error)
                if (failure === 'unknown') showToast({ message: UNKNOWN_OUTCOME[kind] })
                // ADMIN 보호(USER_ADMIN_PROTECTED), 없는 사용자(404) 모두 서버 문구. 404면 다시 받은 패널이 '찾을 수 없음'으로 바뀜
                if (failure === 'refused') showToast({ message: (error as ApiError).message })
            },
        )
    }

    const confirm = () => {
        if (!action) return
        const { kind, employeeNumber, name } = action
        const target = `${employeeNumber} ${name}`
        if (kind === 'suspend') {
            settle(kind, suspendUser.mutateAsync(employeeNumber), () => showToast({ message: `${target} 계정을 정지했습니다.` }))
        } else if (kind === 'resume') {
            // 해제 뒤 상태는 서버가 정함(변경 의무가 남았으면 변경 대기) → 응답의 상태를 그대로 알림
            settle(kind, resumeUser.mutateAsync(employeeNumber), (result) =>
                showToast({ message: `${target} 계정의 정지를 해제했습니다. 상태는 ${USER_STATUS_VIEW[result.status].label}입니다.` }),
            )
        } else {
            settle(kind, resetPassword.mutateAsync(employeeNumber), (result) => {
                setIssued({
                    open: true,
                    target,
                    temporaryPassword: result.temporaryPassword,
                    // 정지 중 초기화는 정지 유지(US-08)
                    note: result.status === 'SUSPENDED' ? '정지 상태는 그대로입니다. 로그인하려면 정지 해제도 해야 합니다.' : undefined,
                })
                // 값을 상태로 옮긴 뒤 MutationCache의 응답(임시 비밀번호)을 바로 지움(gcTime 0과 함께, 설계 2장)
                resetPassword.reset()
            })
        }
    }

    const view = action && CONFIRM[action.kind]
    return (
        <>
            <ConfirmModal
                open={action !== null}
                title={view?.title ?? ''}
                target={action ? `${action.employeeNumber} ${action.name}` : ''}
                result={view?.result ?? ''}
                confirmLabel={view?.confirmLabel ?? ''}
                tone={view?.tone}
                pending={action !== null && requests[action.kind].isPending}
                onConfirm={confirm}
                onClose={onClose}
            />
            <TemporaryPasswordModal
                open={issued.open}
                target={issued.target}
                temporaryPassword={issued.temporaryPassword}
                note={issued.note}
                onClose={() => setIssued(CLOSED)}
            />
        </>
    )
}
