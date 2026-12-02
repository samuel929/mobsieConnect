export function stageLabel(value) {
  return String(value ?? '').trim()
    .replace(/\bstage[\s_-]*(\d+)\b/gi, 'Stage $1')
    .replace(/\bgrade[\s_-]*r\b/gi, 'Grade R')
    .replace(/^(Stage \d+|Grade R)\s+\1$/, '$1');
}
