// This transform only affects the rendered article. Markdown publication reads
// the original files, including fenced source, step numbers and heading order.
interface Node {
  type: string
  name?: string
  value?: string
  lang?: string
  depth?: number
  children?: Node[]
  data?: Record<string, unknown>
  attributes?: { type: string; name: string; value: string }[]
}

function element(name: string, children: Node[], props: Record<string, string> = {}): Node {
  return { type: 'mdxJsxFlowElement', name, children,
    attributes: Object.entries(props).map(([name, value]) => ({ type: 'mdxJsxAttribute', name, value })) }
}

function text(node: Node): string {
  return node.value ?? node.children?.map(text).join('') ?? ''
}

function fences(node: Node): Node {
  if (node.type === 'code') {
    return element('Fence', [], { code: node.value ?? '', language: node.lang ?? '' })
  }
  if (node.children) node.children = node.children.map(fences)
  return node
}

export function editorial() {
  return (tree: Node, file: { path: string }) => {
    fences(tree)
    if (!tree.children || !file.path.includes('/content/')) return
    const guide = file.path.includes('/content/start/')
    const result: Node[] = []
    const steps: Node[] = []
    const ids = new Set<string>()
    let body: Node[] | undefined
    let heading: Record<string, string> = {}
    function finish() {
      if (!body) return
      const cards = body.filter(n => n.name === 'Fence')
      const prose = body.filter(n => n.name !== 'Fence')
      steps.push(element('GuideStep', [element('Prose', prose), element('Cards', cards)], heading))
    }
    for (const node of tree.children) {
      if (node.type === 'heading' && node.depth === 2) {
        const title = text(node)
        const base = title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '')
        let id = base
        for (let n = 2; ids.has(id); n++) id = base + '-' + n
        ids.add(id)
        if (guide) {
          finish()
          heading = { title: title.replace(/^\d+\.\s+/, ''), id }
          body = []
          continue
        }
        node.data = { ...node.data, hProperties: { id } }
      }
      if (body) body.push(node)
      else {
        result.push(node)
        if (node.type === 'paragraph' && result.at(-2)?.depth === 1) result.push(element('ArticleMetadata', []))
      }
    }
    finish()
    if (steps.length) result.push(element('Guide', steps))
    // Keep the inline references readable and collect their resolved values
    // once, after the prose, without putting block content inside a paragraph.
    const references = new Set<string>()
    function collect(node: Node) {
      const path = node.name === 'TokenRef' && node.attributes?.find(a => a.name === 'path')?.value
      if (path) references.add(path)
      node.children?.forEach(collect)
    }
    collect(tree)
    if (references.size) result.push(element('TokenValues', [], { paths: [...references].join(' ') }))
    tree.children = result
  }
}
