// CM-01 · CM-02 공통 모양 — errors 슬라이스 안에서만 씀(index.ts로 공개하지 않음)
import { Link } from 'react-router'
import { useHomeLink } from '../model/useHomeLink'

type ErrorViewProps = {
    code: string
    title: string
    description: string
}

export function ErrorView({ code, title, description }: ErrorViewProps) {
    const home = useHomeLink()

    return (
        <section className="flex flex-col items-start px-8 pt-75">
            <p className="text-error-code">{code}</p>
            <h1 className="mt-4 text-heading">{title}</h1>
            <p className="mt-4.75 whitespace-pre-line text-body text-text-secondary">{description}</p>
            {/* 공통 Button은 '기본 공통 UI' 이슈에서 만듦 — 그때 바꿈. 이동이라 button이 아니라 Link */}
            <Link
                to={home.to}
                className="mt-7.5 flex h-10 w-35 items-center justify-center rounded-md bg-primary text-body text-white"
            >
                {home.name}로 이동
            </Link>
        </section>
    )
}
