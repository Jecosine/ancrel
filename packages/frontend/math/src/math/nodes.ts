import { createElement, type ReactNode } from 'react'
import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5'
import { symbolId } from './latex.js'

const tags = new Set(('span math semantics annotation mtext mn mo mi mspace mover munder munderover ' +
  'msup msub msubsup mfrac mroot msqrt mtable mtr mtd mlabeledtr mrow menclose mstyle mpadded ' +
  'mphantom svg path line').split(' '))
const attributes = new Set(('aria-hidden encoding display mathvariant stretchy accent accentunder ' +
  'displaystyle scriptlevel separator fence largeop movablelimits lspace rspace minsize maxsize ' +
  'width height depth valign voffset notation columnalign columnspacing rowspacing columnlines ' +
  'rowlines linethickness linebreak mathsize viewBox preserveAspectRatio d x1 x2 y1 y2').split(' '))
const lengths = new Set(('height width min-width max-width top bottom left right vertical-align ' +
  'margin margin-left margin-right margin-top padding-left border-top-width border-bottom-width ' +
  'border-right-width border-width').split(' '))
const length = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:em|ex|px|pt|mu|%)?$/

function layout(style: string) {
  const props: Record<string, string> = {}
  for (const field of style.split(';')) {
    const [name, value] = field.split(':').map(s => s.trim())
    if (lengths.has(name) && length.test(value)) {
      props[name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())] = value
    } else if (name === 'position' && value === 'relative') props.position = value
    else if (name === 'border-right-style' && /^(solid|dashed)$/.test(value)) props.borderRightStyle = value
  }
  return props
}

function element(node: DefaultTreeAdapterTypes.ChildNode, key: number): ReactNode {
  if (node.nodeName === '#text' && 'value' in node) return node.value
  if (!('tagName' in node) || !tags.has(node.tagName)) return null
  const props: Record<string, unknown> = { key }
  for (const { name, value } of node.attrs) {
    if (name === 'class') props.className = value
    else if (name === 'style') props.style = layout(value)
    else if (name === 'data-ac-symbol' && symbolId.test(value)) props[name] = value
    else if (name === 'stroke-width' && length.test(value)) props.strokeWidth = value
    else if (attributes.has(name)) props[name] = value
  }
  return createElement(node.tagName, props, node.childNodes.map(element))
}

export function mathNodes(markup: string) {
  return parseFragment(markup).childNodes.map(element)
}
