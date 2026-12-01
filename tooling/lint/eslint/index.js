import { parseException } from '../exceptions.mjs'
import { arbitraryValues, keyName, unwrap } from './classes.js'
import { domainTerms } from './domain.js'

function literal(node) {
  node = unwrap(node)
  if (node?.type === 'ConditionalExpression') return literal(node.consequent) || literal(node.alternate)
  if (node?.type === 'LogicalExpression') return literal(node.right) || (node.operator !== '&&' && literal(node.left))
  return node?.type === 'Literal' || (node?.type === 'TemplateLiteral' && !node.expressions.length) ||
    (node?.type === 'UnaryExpression' && literal(node.argument)) ||
    (node?.type === 'BinaryExpression' && literal(node.left) && literal(node.right))
}

function inlineStyles(report) {
  function check(input) {
    const node = unwrap(input)
    if (node?.type === 'ConditionalExpression') {
      check(node.consequent)
      check(node.alternate)
    } else if (node?.type === 'ObjectExpression') {
      for (const prop of node.properties) {
        if (prop.type === 'SpreadElement') check(prop.argument)
        else if (!String(keyName(prop)).startsWith('--ac-private-') && literal(prop.value)) {
          report(prop, 'Use a class or a controlled --ac-private-* property for literal styles')
        }
      }
    }
  }
  return { JSXAttribute(node) { if (node.name.name === 'style') check(node.value) } }
}

function deepImports(report) {
  function check(node) {
    const value = node?.type === 'TemplateLiteral' && !node.expressions.length ? node.quasis[0].value.cooked : node?.value
    if (/^@ancrel\/[^/]+\/(?:src|dist)(?:\/|$)/.test(value)) report(node, 'Import from a public Ancrel package export')
  }
  return {
    ImportDeclaration(node) { check(node.source) },
    ExportNamedDeclaration(node) { check(node.source) },
    ExportAllDeclaration(node) { check(node.source) },
    ImportExpression(node) { check(node.source) },
    TSImportType(node) { check(node.argument?.literal) },
    TSExternalModuleReference(node) { check(node.expression) },
    CallExpression(node) { if (node.callee.name === 'require') check(node.arguments[0]) },
  }
}

const checks = {
  'no-arbitrary-value': arbitraryValues,
  'no-literal-style': inlineStyles,
  'no-domain-terms': domainTerms,
  'no-deep-import': deepImports,
}
const ruleIds = Object.keys(checks).map(rule => 'ac/' + rule)
const cache = new WeakMap()
function exceptions(source) {
  if (cache.has(source)) return cache.get(source)
  const result = { invalid: [], allowed: new Map() }
  for (const comment of source.getAllComments()) {
    if (comment.type !== 'Block') continue
    const entry = parseException(comment.value, ruleIds)
    if (!entry) continue
    if (entry.error) result.invalid.push({ comment, message: entry.error })
    else {
      const previous = source.getTokenBefore(comment)
      const line = previous?.loc.end.line === comment.loc.start.line ? comment.loc.start.line : source.getTokenAfter(comment)?.loc.start.line
      if (!result.allowed.has(line)) result.allowed.set(line, new Set())
      result.allowed.get(line).add(entry.rule)
    }
  }
  cache.set(source, result)
  return result
}

const rules = {}
for (const [name, check] of Object.entries(checks)) {
  rules[name] = {
    meta: { type: 'problem', schema: [] },
    create(context) {
      const report = (node, message) => {
        if (!exceptions(context.sourceCode).allowed.get(node.loc.start.line)?.has('ac/' + name)) context.report({ node, message })
      }
      return check(report, context)
    },
  }
}
rules['valid-exception'] = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    return { Program() {
      for (const { comment, message } of exceptions(context.sourceCode).invalid) context.report({ loc: comment.loc, message })
    } }
  },
}
export default { meta: { name: '@ancrel/eslint-plugin' }, rules }
