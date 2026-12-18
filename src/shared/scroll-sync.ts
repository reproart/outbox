/**
 * Keeping the editor and the preview of a note at the same place. Both sides know where the blocks of the text are:
 * the editor has the top of every line of the source (measured), the preview has the line of the source each of its
 * blocks starts at and the block's position. A position is a line number with a fraction (7.5 = half way down line 7),
 * which is what is carried from one side to the other; a long paragraph, one line of source and many on the screen,
 * therefore scrolls in step too.
 */

export interface BlockMap {
  /** the line of the source (from 1) each block of the preview starts at, ascending */
  lines: number[]
  /** the top of each block in the preview's scroll area, in px */
  tops: number[]
  /** the height of each block, in px */
  heights: number[]
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi)

/** The line (with fraction, from 1) at the top of the editor, given where each line starts in px */
export function lineAtScroll(lineTops: number[], contentHeight: number, scrollTop: number): number {
  const n = lineTops.length
  if (n === 0) return 1
  let i = 0
  while (i + 1 < n && lineTops[i + 1] <= scrollTop) i++
  const end = i + 1 < n ? lineTops[i + 1] : contentHeight
  const height = end - lineTops[i]
  const frac = height > 0 ? clamp((scrollTop - lineTops[i]) / height, 0, 1) : 0
  return i + 1 + frac
}

/** The scroll position of the editor that puts `line` at its top */
export function scrollOfLine(lineTops: number[], contentHeight: number, line: number): number {
  const n = lineTops.length
  if (n === 0) return 0
  const i = clamp(Math.floor(line) - 1, 0, n - 1)
  const end = i + 1 < n ? lineTops[i + 1] : contentHeight
  const frac = clamp(line - (i + 1), 0, 1)
  return lineTops[i] + frac * (end - lineTops[i])
}

/** The scroll position of the preview that shows `line` at its top; null when the preview has no blocks */
export function previewScrollForLine(map: BlockMap, totalLines: number, line: number): number | null {
  const n = map.lines.length
  if (n === 0) return null
  if (line < map.lines[0]) {
    // before the first block: blank lines or nothing
    return map.tops[0] * clamp((line - 1) / Math.max(map.lines[0] - 1, 1), 0, 1)
  }
  let i = 0
  while (i + 1 < n && map.lines[i + 1] <= line) i++
  const nextLine = i + 1 < n ? map.lines[i + 1] : totalLines + 1
  const span = Math.max(nextLine - map.lines[i], 1)
  const frac = clamp((line - map.lines[i]) / span, 0, 1)
  const end = i + 1 < n ? map.tops[i + 1] : map.tops[i] + map.heights[i]
  return map.tops[i] + frac * (end - map.tops[i])
}

/** The line (with fraction) at the top of the preview, given its scroll position; null when it has no blocks */
export function lineForPreviewScroll(map: BlockMap, totalLines: number, scrollTop: number): number | null {
  const n = map.lines.length
  if (n === 0) return null
  if (scrollTop < map.tops[0]) {
    return 1 + (map.lines[0] - 1) * clamp(map.tops[0] > 0 ? scrollTop / map.tops[0] : 0, 0, 1)
  }
  let i = 0
  while (i + 1 < n && map.tops[i + 1] <= scrollTop) i++
  const end = i + 1 < n ? map.tops[i + 1] : map.tops[i] + map.heights[i]
  const height = end - map.tops[i]
  const frac = height > 0 ? clamp((scrollTop - map.tops[i]) / height, 0, 1) : 0
  const nextLine = i + 1 < n ? map.lines[i + 1] : totalLines + 1
  return map.lines[i] + frac * (nextLine - map.lines[i])
}
