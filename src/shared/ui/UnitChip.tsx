// 품목 표의 단위 칩(EA, L 등)
export function UnitChip({ unit }: { unit: string }) {
    return <span className="inline-flex h-6 min-w-10 items-center justify-center rounded border border-divider px-2 text-label text-text-secondary">{unit}</span>
}
