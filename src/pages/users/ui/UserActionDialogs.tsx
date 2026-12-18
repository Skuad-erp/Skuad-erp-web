// 정지, 정지 해제, 비밀번호 초기화의 확인 모달과 임시 비밀번호 모달. 목록 행 메뉴와 상세 패널이 같이 씀
// 해제 뒤 상태는 서버가 정해서 낙관적 업데이트 없이 다시 받은 상태만 그림
import { useState } from 'react'
import { failureOf, sessionGeneration } from '@/features/order-recovery'
import { useResetUserPassword, useResumeUser, useSuspendUser, type ApiError } from '@/shared/api'
import { ConfirmModal, useToast } from '@/shared/ui'
import { USER_STATUS_VIEW } from '../model/userList'
import { TemporaryPasswordModal } from './TemporaryPasswordModal'

export type UserActionKind = 'suspend' | 'resume' | 'reset'
// 이름은 확인 모달과 토스트 글자용
export type UserAction = { kind: UserActionKind; employeeNumber: string; name: string }

// 되돌릴 수 없는 초기화와 바로 로그아웃되는 정지는 빨강, 해제는 주 버튼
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

// 결과를 모를 때(응답 없음, 503). 정지와 해제는 다시 해도 같아서 잠금 없이 안내만
// 초기화는 응답을 잃으면 임시 비밀번호를 알 길이 없어 다시 초기화하라고 안내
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

    // 임시 비밀번호는 이 상태에만 둠. 닫으면 값만 비우고 모달은 남겨 둠(커서가 돌아가게)
    const [issued, setIssued] = useState<IssuedPassword>(CLOSED)

    // 그사이 로그인한 사람이 바뀌었으면 결과를 버림. 성공, 실패 모두 확인 모달을 닫고 알림(열린 동안 토스트는 dim에 가려짐)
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
                // ADMIN 보호, 404 모두 서버 문구. 404면 다시 받은 패널이 '찾을 수 없음'으로 바뀜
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
            // 해제 뒤 상태는 서버가 정해서 응답의 상태로 알림
            settle(kind, resumeUser.mutateAsync(employeeNumber), (result) =>
                showToast({ message: `${target} 계정의 정지를 해제했습니다. 상태는 ${USER_STATUS_VIEW[result.status].label}입니다.` }),
            )
        } else {
            settle(kind, resetPassword.mutateAsync(employeeNumber), (result) => {
                setIssued({
                    open: true,
                    target,
                    temporaryPassword: result.temporaryPassword,
                    // 정지 중 초기화는 정지 유지
                    note: result.status === 'SUSPENDED' ? '정지 상태는 그대로입니다. 로그인하려면 정지 해제도 해야 합니다.' : undefined,
                })
                // 상태로 옮긴 뒤 MutationCache의 임시 비밀번호를 바로 지움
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
