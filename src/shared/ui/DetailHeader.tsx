// 주문 상세 머리(위치 줄, 뒤로, 번호, 상태, 오른쪽 버튼). 발주 요청과 구매 주문이 같이 씀
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { IconChevronLeft } from '@tabler/icons-react'
import { useGoBack } from '@/shared/lib'
import { StatusDot, type StatusTone } from './StatusDot'

type DetailHeaderProps = {
    list: { label: string; to: string } // 위치 줄 첫 칸. 상세 주소는 '{to}/{number}'
    number: string // 주소에서 받음(불러오는 중이나 오류에도 보이게)
    status?: { label: string; tone: StatusTone } // 받은 상세의 상태. 아직 없으면 비움
    // 상세 아래 화면 이름(예: 출고 처리). 있으면 위치 줄의 번호가 상세 링크가 됨
    page?: string
    backTo: string // 이전 기록이 없을 때 뒤로가 갈 곳
    children?: ReactNode // 오른쪽 버튼
}

export function DetailHeader({ list, number, status, page, backTo, children }: DetailHeaderProps) {
    const back = useGoBack(backTo)
    return (
        <div className="flex flex-col gap-1">
            <nav aria-label="위치" className="text-caption text-text-secondary">
                <Link to={list.to} className="hover:underline">
                    {list.label}
                </Link>
                <span aria-hidden> / </span>
                {page ? (
                    <>
                        <Link to={`${list.to}/${number}`} className="hover:underline">
                            {number}
                        </Link>
                        <span aria-hidden> / </span>
                        <span aria-current="page">{page}</span>
                    </>
                ) : (
                    <span aria-current="page">{number}</span>
                )}
            </nav>
            <div className="flex h-10 items-center gap-3">
                <button
                    type="button"
                    onClick={back}
                    aria-label="뒤로"
                    className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-border-input bg-white text-text"
                >
                    <IconChevronLeft size={16} aria-hidden />
                </button>
                {/* 화면 이름도 제목 안에 둠(화면 읽기 프로그램이 함께 읽게) */}
                <h1 className="flex items-center gap-3 text-title text-text">
                    {number}
                    {page && (
                        <>
                            <span aria-hidden className="h-5 w-px bg-divider" />
                            <span>{page}</span>
                        </>
                    )}
                </h1>
                {status && <DetailStatus {...status} />}
                {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
            </div>
        </div>
    )
}

// 목록과 같은 점과 글자. 끝난 회색 상태(muted)만 글자도 흐리게
function DetailStatus({ label, tone }: { label: string; tone: StatusTone }) {
    if (tone === 'muted') {
        return (
            <span className="inline-flex items-center gap-1.5 text-body whitespace-nowrap text-text-hint">
                <span aria-hidden className="size-2 shrink-0 rounded-full bg-border-input" />
                {label}
            </span>
        )
    }
    return <StatusDot tone={tone}>{label}</StatusDot>
}
