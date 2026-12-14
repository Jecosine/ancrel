import { existsSync, readFileSync } from 'node:fs'
import stylelint from 'stylelint'
import { parseException } from '../exceptions.mjs'
import { globalSelector, hasRawColor, hasRawDimension, nodes, values } from './css.js'

const rules = ['ac/no-raw-color', 'ac/no-raw-dimension', 'ac/known-token', 'ac/no-global-selectors']
const component = /(?:^|[/\\])packages[/\\]frontend[/\\][^/\\]+[/\\]src[/\\].*\.css$/i
const application = /(?:^|[/\\])(?:apps[/\\]docs|examples)[/\\].*\.css$/i
const generated = new URL('../../../packages/frontend/tokens/dist/allowlist.json', import.meta.url)
const exceptionCache = new WeakMap()

export function knownTokens(allowlistPath, distribution = generated) {
  const path = allowlistPath ?? distribution
  if (!existsSync(path)) throw new Error('Missing token allowlist ' + path + '. Run pnpm --filter @ancrel/tokens build first.')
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
  return stylelint.createPlugin(name, enabled => (root, result) => {
    if (!enabled) return
    const report = (node, message, mandatory = false) => {
      const { allowed } = exceptions(root)
      const exempt = allowed.get(node)?.has(name) || (node.type === 'decl' && allowed.get(node.parent)?.has(name))
      if (mandatory || !exempt) {
        stylelint.utils.report({ ruleName: name, result, node, message: message + ' (' + name + ')' })
      }
    }
    check(root, report, result.stylelint.config.rules['ac/known-token']?.[1]?.allowlistPath)
  })
}

const colorProperty = /(?:^|-)color$|^(?:background|border|box-shadow|fill|stroke)(?:-|$)/i
const dimensionProperty = /^(?:(?:padding|margin)(?:-(?:top|right|bottom|left|(?:inline|block)(?:-start|-end)?))?|(?:row-|column-)?gap|border(?:-(?:top|bottom|start|end)-(?:left|right|start|end))?-radius|font-size|line-height|transition-duration)$/i
const borderWidth = /^border(?:-(?:top|right|bottom|left|(?:inline|block)(?:-start|-end)?))?(?:-width)?$/i

// Resolve every definition, including later overrides. Only promote names whose
// dependencies have already passed, so cycles and tainted aliases stay private.
const tokenCache = new WeakMap()
function tokenScope(root, allowlistPath) {
  if (tokenCache.has(root)) return tokenCache.get(root)
  const known = knownTokens(allowlistPath)
  const definitions = new Map()
  root.walkDecls(/^--/, decl => {
    if (/^--ac-(?!private-)/.test(decl.prop)) return
    if (!definitions.has(decl.prop)) definitions.set(decl.prop, [])
    definitions.get(decl.prop).push(decl)
  })
  const local = new Set()
  let changed
  do {
    changed = false
    for (const [name, declarations] of definitions) {
      if (local.has(name)) continue
      const valid = declarations.every(decl => !hasRawDimension(decl) && !hasRawColor(decl) &&
        [...nodes(values(decl))].every(node => node.type !== 'var' ||
          local.has(node.value.name.ident) || publicToken(node.value.name.ident, known)))
      if (valid) {
        local.add(name)
        changed = true
      }
    }
  } while (changed)
  const scope = { local, definitions, known }
  tokenCache.set(root, scope)
  return scope
}

function publicToken(name, known) {
  return !/^--ac-(ref|private)-/.test(name) && known.has(name)
}

export default [
  plugin('ac/no-raw-color', (root, report) => root.walkDecls(decl => {
    if ((decl.prop.startsWith('--') || colorProperty.test(decl.prop)) && hasRawColor(decl)) report(decl, 'Use a color token in ' + decl.prop)
  })),
  plugin('ac/no-raw-dimension', (root, report, allowlistPath) => {
    if (/[/\\]packages[/\\]frontend[/\\]tokens[/\\]dist[/\\]/.test(root.source.input.file ?? '')) return
    const { local } = tokenScope(root, allowlistPath)
    root.walkDecls(decl => {
      if ((decl.prop.startsWith('--') || /^font$/i.test(decl.prop) || dimensionProperty.test(decl.prop) ||
          borderWidth.test(decl.prop)) && hasRawDimension(decl, local)) report(decl, 'Use a dimension token in ' + decl.prop)
    })
  }),
  plugin('ac/known-token', (root, report, allowlistPath) => {
    const { local, definitions, known } = tokenScope(root, allowlistPath)
    root.walkDecls(decl => {
      if (decl.prop.startsWith('--ac-ref-')) report(decl, 'Reference token ' + decl.prop + ' is private to the token compiler', true)
      if (!/var\s*\(|\\/i.test(decl.value)) return
      for (const token of nodes(values(decl))) {
        if (token.type !== 'var') continue
        const name = token.value.name.ident
        if (!name.startsWith('--ac-') && !definitions.has(name)) continue
        const allowed = local.has(name) || publicToken(name, known)
        if (!allowed) report(decl, 'Unknown or private token ' + name, name.startsWith('--ac-ref-'))
      }
    })
  }),
  plugin('ac/no-global-selectors', (root, report) => {
    const filename = root.source.input.file ?? ''
    const app = application.test(filename)
    if (!app && !component.test(filename)) return
    root.walkRules(rule => {
      if (globalSelector(rule, app)) report(rule, app ? 'Anchor each branch to the app and avoid component internals' : 'Scope selector to a component class')
    })
  }),
  plugin('ac/valid-exception', (root, report) => {
    for (const { comment, message } of exceptions(root).invalid) report(comment, message)
  }),
]
