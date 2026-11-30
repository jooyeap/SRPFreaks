/**
 * 서열표 폴더 화면의 탭(`목록 | 현황`, D113)을 옆 폴더로 옮길 때 이어 가는 값.
 * 폴더 화면은 난이도마다 새로 마운트되어서(page.tsx의 key) 화면 안의 state가 이동하면 사라진다. 현황 탭을 보다가 아래 이웃 난이도 버튼을 눌렀을 때
 * 목록 탭으로 돌아가 버리면 숫자를 비교하며 넘겨 보기 어려워서, 이동하는 순간에만 메모리에 잠깐 남긴다.
 * 주소·localStorage에는 쓰지 않는다(탭은 기기에 기억하지 않는다). 이동이 실제로 일어나지 않았을 때 남은 값이 나중 진입에 새지 않게 몇 초 안에 쓰이지 않으면 버린다.
 */
export type FolderTab = "list" | "detail";

const CARRY_TTL_MS = 5000;

let carried: { tab: FolderTab; at: number } | null = null;

/** 이웃 폴더로 옮기기 직전에 지금 탭을 남긴다 */
export function carryFolderTab(tab: FolderTab): void {
  carried = { tab, at: Date.now() };
}

/** 옮겨 온 직후의 시작 탭. 없거나 오래됐으면 null(= 목록). 읽기만 한다(개발 모드의 이중 렌더가 값을 먼저 쓰지 않게, 지우는 것은 clearCarriedFolderTab) */
export function peekCarriedFolderTab(): FolderTab | null {
  if (carried === null || Date.now() - carried.at > CARRY_TTL_MS) return null;
  return carried.tab;
}

export function clearCarriedFolderTab(): void {
  carried = null;
}
