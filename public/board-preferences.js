export const BOARD_PREFERENCE_KEY='roses-board-view-v1';
export function readBoardPreferences(storage) {
  let saved;
  try { saved=JSON.parse(storage?.getItem(BOARD_PREFERENCE_KEY)||'null'); } catch {}
  return {mode:saved?.mode==='2d'?'2d':'3d',angle:saved?.angle==='overhead'?'overhead':'angled'};
}
export function saveBoardPreferences(storage,preferences) {
  try { storage?.setItem(BOARD_PREFERENCE_KEY,JSON.stringify(preferences)); } catch {}
}
