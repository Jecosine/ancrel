'use client'

import { useEffect, useRef, useState } from 'react'
import { projectPoint } from '@ancrel/client-core/snapshots'
import { RegionOverlay, SafeImage, type RegionMark, type RegionRect } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import './example.css'

const images = [
  { src: new URL('./first.png', import.meta.url).href, title: 'A　基准图', alt: '① 基准图，中心右下方的峰顶区域已确认', x: 0.57, y: 0.58 },
  { src: new URL('./second.png', import.meta.url).href, title: 'B　对照图', alt: '② 对照图，中心左上方的峰顶区域为草稿', x: 0.43, y: 0.42 },
]

// Use the same marks in the key so it stays accurate in print and forced colors.
const swatch = { x: 0, y: 0, w: 42, h: 20 }
const box = { x: 2, y: 3, w: 38, h: 14 }
const link = { from: { x: 2, y: 10 }, to: { x: 40, y: 10 } }
const legend: [string, RegionMark][] = [
  ['确认区域', { type: 'bbox', rect: box }],
  ['草稿区域', { type: 'bbox', rect: box, draft: true }],
  ['放大范围', { type: 'inset-zoom', window: box }],
  ['确认连线', { type: 'pair-link', ...link }],
  ['草稿连线', { type: 'pair-link', ...link, draft: true }],
]

function project(panel: RegionRect, index: number, stacked: boolean) {
  const { x, y } = images[index]
  const point = (x: number, y: number) => projectPoint({ x, y }, { width_px: 1200, height_px: 900, panel })
  // Both images are axis-aligned. One eighth of the width spans one sixth of the height.
  function square(radius: number) {
    const start = point(x - radius, y - radius * 4 / 3)
    const end = point(x + radius, y + radius * 4 / 3)
    return { ...start, w: end.x - start.x, h: end.y - start.y }
  }
  const rect = square(0.12)
  const marks: RegionMark[] = [
    { type: 'inset-zoom', window: square(0.19) },
    { type: 'bbox', rect, draft: index === 1 },
    { type: 'callout', anchor: rect, label: String(index + 1) },
  ]
  const offset = index === 0 ? 0.12 : -0.12
  const endpoint = stacked ? point(x, y + offset * 4 / 3) : point(x + offset, y)
  return { marks, endpoint }
}

export default function App({ grayscale = false }: { grayscale?: boolean }) {
  const frame = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState<boolean[]>([])
  const [panels, setPanels] = useState<RegionRect[]>([])

  useEffect(() => {
    const container = frame.current!
    const sections = Array.from(container.querySelectorAll('section'))
    // An eager image can finish before the static page hydrates.
    setLoaded(sections.map(section => {
      const image = section.querySelector('img')
      return Boolean(image?.complete && image.naturalWidth)
    }))
    const observer = new ResizeObserver(() => {
      const bounds = container.getBoundingClientRect()
      const boxes = sections.map(section => {
        const { left, top, width, height } = section.getBoundingClientRect()
        return { x: left - bounds.left, y: top - bounds.top, w: width, h: height }
      })
      setPanels(boxes.every(box => box.w > 0 && box.h > 0) ? boxes : [])
    })
    observer.observe(container)
    return () => observer.disconnect()
  }, [])

  function ready(index: number, value: boolean) {
    setLoaded(previous => images.map((_, i) => i === index ? value : previous[i]))
  }

  const [first, second] = panels
  const stacked = second && second.y > first.y
  const projected = panels.map((panel, index) => project(panel, index, stacked))
  const paired = projected.length === 2 && loaded[0] && loaded[1]
  const frameClip = second && { x: 0, y: 0, w: second.x + second.w, h: second.y + second.h }

  return <figure className="ac-RegionExample" data-grayscale={grayscale}>
    <figcaption className="ac-RegionExampleHeading">
      峰顶位置对照
      {paired && <span>① 已确认，② 和两图的对应关系待确认</span>}
    </figcaption>
    <div className="ac-RegionExamplePair" ref={frame}>
      {images.map(({ src, alt, title }, i) => <section className="ac-RegionExamplePanel" key={src}>
        <SafeImage src={src} alt={alt} loading="eager" onLoad={() => ready(i, true)}
          onLoadError={() => ready(i, false)} />
        <span className="ac-RegionExampleTitle">{title}</span>
      </section>)}
      {frameClip && <svg className="ac-RegionExampleLayer" aria-hidden="true" focusable="false"
        viewBox={`0 0 ${frameClip.w} ${frameClip.h}`}>
        {paired && <RegionOverlay clip={frameClip}
          marks={[{ type: 'pair-link', from: projected[0].endpoint, to: projected[1].endpoint, draft: true }]} />}
        {projected.map(({ marks }, i) => loaded[i] && <RegionOverlay key={i} clip={panels[i]} marks={marks} />)}
      </svg>}
    </div>
    <div className="ac-RegionExampleLegend">
      {legend.map(([label, mark]) => <span key={label}>
        <svg width={swatch.w} height={swatch.h} aria-hidden="true" focusable="false">
          <RegionOverlay clip={swatch} marks={[mark]} />
        </svg>
        {label}
      </span>)}
    </div>
  </figure>
}
