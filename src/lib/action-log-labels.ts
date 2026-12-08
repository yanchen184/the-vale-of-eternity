/** 行動紀錄代碼的中文名稱；新增代碼時要一起補，測試會掃描寫入點檢查 */
export const ACTION_LABELS: Record<string, string> = {
  draw: '抽牌',
  sell: '賣掉',
  tame: '召喚',
  pass: '跳過',
  return: '回手',
  discard: '棄置',
  move_to_hand: '上手',
  move_to_sanctuary: '移至棲息地',
  move_from_sanctuary: '從棲息地移回',
  select_artifact: '選擇神器',
  toggle_zone: '切換區域',
  resolution: '結算效果',
  card_effect: '召喚效果',
}

export function getActionLabel(action: string): string {
  return ACTION_LABELS[action] ?? '其他動作'
}
