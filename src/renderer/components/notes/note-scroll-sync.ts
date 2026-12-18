import {
  type BlockMap,
  lineAtScroll,
  lineForPreviewScroll,
  previewScrollForLine,
  scrollOfLine,
} from '@shared/scroll-sync'
import { type RefObject, useEffect, useRef } from 'react'

const MIRROR_STYLES = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
  'letterSpacing',
  'lineHeight',
  'textTransform',
  'wordSpacing',
  'textIndent',
  'tabSize',
  'wordBreak',
  'overflowWrap',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
] as const

const cache = new WeakMap<HTMLTextAreaElement, { text: string; width: number; tops: number[] }>()

/**
 * Where each line of the source starts in a text field's scroll area, in px. Measured on a hidden copy of the field
 * (same font, padding and width) with one block to a line, because a line that wraps takes several screen lines.
 * Kept for as long as the text and the width stay the same.
 */
export function measureLineTops(ta: HTMLTextAreaElement): number[] {
  const width = ta.clientWidth
  const hit = cache.get(ta)
  if (hit && hit.text === ta.value && hit.width === width) return hit.tops
  const mirror = document.createElement('div')
  const cs = getComputedStyle(ta)
  for (const key of MIRROR_STYLES) mirror.style[key] = cs[key]
  Object.assign(mirror.style, {
    position: 'absolute',
    visibility: 'hidden',
    left: '-99999px',
    top: '0',
    boxSizing: 'border-box',
    width: `${width}px`,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  })
  const rows = ta.value.split('\n').map((line) => {
    const row = document.createElement('div')
    // an empty line still takes its height
    row.textContent = line === '' ? '\u200b' : line
    mirror.appendChild(row)
    return row
  })
  document.body.appendChild(mirror)
  const tops = rows.map((r) => r.offsetTop)
  mirror.remove()
  cache.set(ta, { text: ta.value, width, tops })
  return tops
}

/** The blocks of the preview with their place; null when what is drawn does not fit the lines the text said */
export function measureBlocks(scroller: HTMLElement, container: Element | null, lines: number[]): BlockMap | null {
  if (!container || lines.length === 0 || container.children.length !== lines.length) return null
  const base = scroller.getBoundingClientRect().top - scroller.scrollTop
  const tops: number[] = []
  const heights: number[] = []
  for (const child of Array.from(container.children)) {
    const r = child.getBoundingClientRect()
    tops.push(r.top - base)
    heights.push(r.height)
  }
  return { lines, tops, heights }
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi)
const maxScroll = (el: HTMLElement) => Math.max(el.scrollHeight - el.clientHeight, 0)

/**
 * Scrolling either the text field or its preview scrolls the other to the same place of the text. By blocks of the
 * source when the preview's blocks match the lines (the usual case), by proportion otherwise; the ends meet.
 * The side that is moved by this is not listened to for a moment, so the two do not chase each other.
 */
export function useScrollSync(options: {
  enabled: boolean
  editor: RefObject<HTMLTextAreaElement | null>
  preview: RefObject<HTMLDivElement | null>
  /** the line of the source each block of the preview starts at, as the preview last read them */
  blockLines: RefObject<number[]>
  /** changes whenever the text does: the preview is aligned again then */
  text: string
}) {
  const { enabled, editor, preview, blockLines, text } = options
  const quietUntil = useRef({ editor: 0, preview: 0 })

  // biome-ignore lint/correctness/useExhaustiveDependencies: `text` re-aligns the two after an edit
  useEffect(() => {
    const ta = editor.current
    const pv = preview.current
    if (!enabled || !ta || !pv) return
    const container = () => pv.querySelector('.msg-content > div')
    const moveTo = (el: HTMLElement, side: 'editor' | 'preview', top: number) => {
      const target = clamp(top, 0, maxScroll(el))
      if (Math.abs(el.scrollTop - target) < 1) return
      quietUntil.current[side] = performance.now() + 80
      el.scrollTop = target
    }
    const lineCount = () => ta.value.split('\n').length

    const fromEditor = () => {
      if (performance.now() < quietUntil.current.editor) return
      if (ta.scrollTop <= 0) return moveTo(pv, 'preview', 0)
      if (ta.scrollTop >= maxScroll(ta) - 1) return moveTo(pv, 'preview', maxScroll(pv))
      const tops = measureLineTops(ta)
      const line = lineAtScroll(tops, ta.scrollHeight, ta.scrollTop)
      const map = measureBlocks(pv, container(), blockLines.current ?? [])
      const target = map ? previewScrollForLine(map, lineCount(), line) : null
      moveTo(pv, 'preview', target ?? (ta.scrollTop / Math.max(maxScroll(ta), 1)) * maxScroll(pv))
    }
    const fromPreview = () => {
      if (performance.now() < quietUntil.current.preview) return
      if (pv.scrollTop <= 0) return moveTo(ta, 'editor', 0)
      if (pv.scrollTop >= maxScroll(pv) - 1) return moveTo(ta, 'editor', maxScroll(ta))
      const map = measureBlocks(pv, container(), blockLines.current ?? [])
      const line = map ? lineForPreviewScroll(map, lineCount(), pv.scrollTop) : null
      if (line === null) return moveTo(ta, 'editor', (pv.scrollTop / Math.max(maxScroll(pv), 1)) * maxScroll(ta))
      moveTo(ta, 'editor', scrollOfLine(measureLineTops(ta), ta.scrollHeight, line))
    }
    ta.addEventListener('scroll', fromEditor, { passive: true })
    pv.addEventListener('scroll', fromPreview, { passive: true })
    // after an edit the preview has been drawn again: it is put where the text is
    const frame = requestAnimationFrame(fromEditor)
    return () => {
      cancelAnimationFrame(frame)
      ta.removeEventListener('scroll', fromEditor)
      pv.removeEventListener('scroll', fromPreview)
    }
  }, [enabled, editor, preview, blockLines, text])
}
