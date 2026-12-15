/**
 * Whether a click landed on an empty place of a note (its margins, the gaps between paragraphs, the free end of a line)
 * and not on its text or on something that does something. A double click on text selects a word, and that must stay as
 * it is: the note folds and unfolds only on a double click where there is nothing to select.
 */

/** Elements that are content or controls: a click on them is never "empty" */
const CONTENT = 'a, button, input, textarea, select, img, svg, pre, table, code, .katex, [role="button"], video, audio'
/** Elements that hold text: empty only where the click is outside the lines of text they hold */
const TEXT = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, span, strong, em, del, dt, dd, summary, label'

function inside(rect: { left: number; right: number; top: number; bottom: number }, x: number, y: number, slack = 2) {
  return x >= rect.left - slack && x <= rect.right + slack && y >= rect.top - slack && y <= rect.bottom + slack
}

export function isEmptyArea(target: Element, x: number, y: number): boolean {
  if (target.closest(CONTENT)) return false
  const textBlock = target.closest(TEXT)
  if (!textBlock) return true
  // a block of text is empty where no line of its text is: right of a short line, below the last one
  const range = document.createRange()
  range.selectNodeContents(textBlock)
  const rects = Array.from(range.getClientRects?.() ?? [])
  // where the lines cannot be measured the click counts as on text, so that nothing folds by mistake
  if (rects.length === 0) return false
  return !rects.some((r) => inside(r, x, y))
}
