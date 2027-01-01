// Sign-ins of one address over time. Above the line they worked, below it they were denied.
import { useSyncExternalStore } from 'react'

export interface Dot { t: number; ok: boolean; familiar?: boolean; refused?: boolean; guess?: boolean }

const R = 4.2
const narrow = matchMedia('(max-width: 820px)')
const useNarrow = () => useSyncExternalStore((f) => { narrow.addEventListener('change', f); return () => narrow.removeEventListener('change', f) }, () => narrow.matches)

export function Dots({ dots, from, to, height = 132, show, bands = [], label, width: wide = 560 }: { dots: Dot[]; from: number; to: number; height?: number; show: 'result' | 'people'; bands?: { from: number; to: number; kind: string }[]; label: string; width?: number }) {
  const width = Math.min(wide, useNarrow() ? 430 : wide)
  const mid = height * 0.42
  const x = (t: number) => 8 + ((t - from) / (to - from)) * (width - 16)
  const heights = new Map<string, number>()
  const placed = dots.map((d) => {
    const slot = Math.round(x(d.t) / (R * 2.15))
    const key = `${slot} ${d.ok}`
    const n = heights.get(key) ?? 0
    heights.set(key, n + 1)
    return { ...d, cx: slot * R * 2.15, n }
  })
  const tall = (ok: boolean) => Math.max(1, ...placed.filter((p) => p.ok === ok).map((p) => p.n + 1))
  const up = Math.min(R * 2.15, (mid - 10) / tall(true)), down = Math.min(R * 2.15, (height - mid - 10) / tall(false))
  return (
    <svg className="dots" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      {bands.map((b, i) => <rect key={i} className={`band ${b.kind}`} x={x(Math.max(from, b.from))} width={Math.max(0, x(Math.min(to, b.to)) - x(Math.max(from, b.from)))} y={0} height={height} />)}
      <line x1={0} x2={width} y1={mid} y2={mid} />
      {placed.map((p, i) => (
        <circle key={i} cx={p.cx} cy={p.ok ? mid - 8 - p.n * up : mid + 8 + p.n * down} r={R - 0.7} className={`${p.ok ? 'ok' : 'no'} ${show === 'people' && !p.familiar ? 'stranger' : ''} ${p.refused ? 'refused' : ''}`} />
      ))}
    </svg>
  )
}
