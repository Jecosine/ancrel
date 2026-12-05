import { existsSync, readFileSync } from 'node:fs'
import stylelint from 'stylelint'
import { parseException } from '../exceptions.mjs'
import { globalSelector, hasRawColor, hasRawDimension, nodes, values } from './css.js'

const rules = ['ac/no-raw-color', 'ac/no-raw-dimension', 'ac/known-token', 'ac/no-global-selectors']
const component = /(?:^|[/\\])packages[/\\]frontend[/\\](?:ui|workspace|math)[/\\]src[/\\].*\.css$/i
const generated = new URL('../../../packages/frontend/tokens/dist/allowlist.json', import.meta.url)
const fixture = new URL('../fixtures/allowlist.fixture.json', import.meta.url)
const exceptionCache = new WeakMap()

export function knownTokens(allowlistPath, distribution = generated) {
  const path = allowlistPath ?? (existsSync(distribution) ? distribution : fixture)
  const { vars } = JSON.parse(readFileSync(path, 'utf8'))
  if (!Array.isArray(vars)) throw new Error('Expected vars array in ' + path)
  return new Set(vars)
}

function exceptions(root) {
  if (exceptionCache.has(root)) return exceptionCache.get(root)
  const result = { allowed: new Map(), invalid: [] }
  root.walkComments(comment => {
    const directive = parseException(comment.text, rules)
    if (!directive) return
    if (directive.error) {
      result.invalid.push({ comment, message: directive.error })
      return
    }
    // A trailing directive annotates the previous sibling. A standalone
    // directive annotates the next declaration or selector in this block.
    const prev = comment.prev()
    let target = prev?.source.end.line === comment.source.start.line && prev.type !== 'comment' ? prev : comment.next()
    while (target?.type === 'comment') target = target.next()
    if (!result.allowed.has(target)) result.allowed.set(target, new Set())
    result.allowed.get(target).add(directive.rule)
  })
  exceptionCache.set(root, result)
  return result
}

function plugin(name, check) {
  return stylelint.createPlugin(name, (enabled, options = {}) => (root, result) => {
    if (!enabled) return
    const report = (node, message, mandatory = false) => {
      const { allowed } = exceptions(root)
      const exempt = allowed.get(node)?.has(name) || (node.type === 'decl' && allowed.get(node.parent)?.has(name))
      if (mandatory || !exempt) {
        stylelint.utils.report({ ruleName: name, result, node, message: message + ' (' + name + ')' })
      }
    }
    check(root, report, options)
  })
}

const colorProperty = /(?:^|-)color$|^(?:background|border|box-shadow|fill|stroke)(?:-|$)/i
const dimensionProperty = /^(?:(?:padding|margin)(?:-(?:top|right|bottom|left|(?:inline|block)(?:-start|-end)?))?|(?:row-|column-)?gap|border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius|font-size|line-height|transition-duration)$/i
const borderWidth = /^border(?:-(?:top|right|bottom|left|(?:inline|block)(?:-start|-end)?))?(?:-width)?$/i

export default [
  plugin('ac/no-raw-color', (root, report) => root.walkDecls(decl => {
    if (!decl.prop.startsWith('--') && colorProperty.test(decl.prop) && hasRawColor(decl)) report(decl, 'Use a color token in ' + decl.prop)
  })),
  plugin('ac/no-raw-dimension', (root, report) => root.walkDecls(decl => {
    if ((dimensionProperty.test(decl.prop) || borderWidth.test(decl.prop)) && hasRawDimension(decl)) report(decl, 'Use a dimension token in ' + decl.prop)
  })),
  plugin('ac/known-token', (root, report, { allowlistPath }) => {
    const known = knownTokens(allowlistPath)
    const local = new Set()
    if (component.test(root.source.input.file ?? '')) root.walkDecls(/^--ac-private-/, decl => { local.add(decl.prop) })
    root.walkDecls(decl => {
      if (decl.prop.startsWith('--ac-ref-')) report(decl, 'Reference token ' + decl.prop + ' is private to the token compiler', true)
      if (!/var\s*\(|\\/i.test(decl.value)) return
      for (const token of nodes(values(decl))) {
        if (token.type !== 'var') continue
        const name = token.value.name.ident
        if (!name.startsWith('--ac-')) continue
        const allowed = name.startsWith('--ac-private-') ? local.has(name) : !name.startsWith('--ac-ref-') && known.has(name)
        if (!allowed) report(decl, 'Unknown or private token ' + name, name.startsWith('--ac-ref-'))
      }
    })
  }),
  plugin('ac/no-global-selectors', (root, report) => {
    if (!component.test(root.source.input.file ?? '')) return
    root.walkRules(rule => {
      if (globalSelector(rule)) report(rule, 'Scope selector to a component class')
    })
  }),
  plugin('ac/valid-exception', (root, report) => {
    for (const { comment, message } of exceptions(root).invalid) report(comment, message)
  }),
]
