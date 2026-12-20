// 목록 줄 안 작은 버튼 모양. 상태 칸(ActiveStatus)과 줄 끝 [수정](TextAction)이 같이 씀(12/20)
// 테두리를 늘 둬 누를 수 있는 칸인 게 보이게. 색은 [초기화] 같은 흰 버튼과 같은 border-input
export const ROW_BUTTON = [
    'inline-flex h-7 cursor-pointer items-center whitespace-nowrap rounded-full border border-border-input bg-white px-2.5',
    'hover:border-text-secondary hover:bg-surface-subtle',
].join(' ')
