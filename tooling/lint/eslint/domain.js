import { readFileSync } from 'node:fs'
import { keyName, unwrap } from './classes.js'

const terms = readFileSync(new URL('../domain-terms.txt', import.meta.url), 'utf8').trim().split(/\s+/)
  .map(term => term.replaceAll('-', ' '))
const domain = new RegExp('(?:^| )(' + terms.join('|') + ')(?: |$)')

function domainTerm(name) {
  return name.replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/([a-z])([A-Z])/g, '$1 $2')
    .toLowerCase().split(/[^a-z]+/).join(' ').match(domain)?.[1]
}

export function domainTerms(report, context) {
  if (!/(?:^|[/\\])packages[/\\]frontend[/\\]/.test(context.filename)) return {}
  const seen = new WeakSet()
  function check(node, name = node?.name ?? node?.value) {
    if (typeof name !== 'string' || seen.has(node)) return
    seen.add(node)
    // Only the exact UI slot keys are generic. Keep checking their types,
    // values and compound names such as BrandBadge and PresetView.
    if (node.parent?.type === 'TSPropertySignature' && node.parent.key === node &&
        (name === 'brand' || name === 'preset')) return
    // The public descriptor source enum has a single historical wire spelling.
    if (name === 'preset' && node.type === 'Literal' &&
        /(?:^|\/)packages\/frontend\/workspace\/src\/model\/contract\.ts$/.test(context.filename.replaceAll('\\', '/'))) {
      const union = node.parent?.parent
      const field = union?.parent?.parent
      if (union?.type === 'TSUnionType' && union.types.length === 3 &&
          union.types.every((member, i) => member.literal?.value === ['remote', 'custom', 'preset'][i]) &&
          field?.type === 'TSPropertySignature' && keyName(field) === 'source' &&
          field.parent.parent.type === 'TSInterfaceDeclaration' &&
          field.parent.parent.id.name === 'ModelDescriptor') return
    }
    const term = domainTerm(name)
    if (term) report(node, 'Public identifier "' + name + '" contains domain term "' + term + '"')
  }
  // Walk type syntax only. Implementation-local variables and comments never
  // enter this traversal, even for an exported function or class.
  function typeNames(node) {
    if (!node) return
    if (node.type === 'Identifier' || node.type === 'Literal') check(node)
    for (const key of context.sourceCode.visitorKeys[node.type] ?? []) {
      const child = node[key]
      if (Array.isArray(child)) child.forEach(typeNames)
      else typeNames(child)
    }
  }
  function signature(node) {
    if (!node) return
    typeNames(node.typeParameters)
    typeNames(node.returnType)
    for (const param of node.params ?? []) {
      const binding = param.type === 'AssignmentPattern' ? param.left : param
      check(binding)
      typeNames(binding.typeAnnotation)
    }
  }
  function publicShape(node) {
    if (!node) return
    signature(node)
    if (node.type === 'ObjectExpression') {
      for (const member of node.properties) {
        if (member.type !== 'Property') continue
        check(member.key, keyName(member))
        publicShape(unwrap(member.value))
      }
    }
  }
  function declaration(node, checkName = true) {
    if (!node) return
    if (checkName) check(node.id)
    if (node.type === 'VariableDeclaration') {
      for (const variable of node.declarations) {
        for (const { identifiers } of context.sourceCode.getDeclaredVariables(variable)) identifiers.forEach(id => check(id))
        typeNames(variable.id.typeAnnotation)
        publicShape(unwrap(variable.init))
      }
    }
    if (node.type === 'ClassDeclaration') {
      for (const member of node.body.body) {
        if (member.accessibility === 'private' || member.key?.type === 'PrivateIdentifier') continue
        check(member.key)
        typeNames(member.typeAnnotation)
        signature(member.value)
      }
    }
    if (node.type === 'TSEnumDeclaration') node.body.members.forEach(member => check(member.id))
    typeNames(node.typeAnnotation)
    if (node.type === 'TSInterfaceDeclaration') {
      node.extends.forEach(typeNames)
      typeNames(node.body)
    }
    publicShape(node)
  }
  function exportedBinding(identifier) {
    const scope = context.sourceCode.getScope(identifier)
    const variable = scope.set.get(identifier.name)
    for (const def of variable?.defs ?? []) {
      declaration(def.node, false)
      if (def.type === 'Variable') {
        typeNames(def.node.id.typeAnnotation)
        publicShape(unwrap(def.node.init))
      }
    }
  }
  return {
    ExportNamedDeclaration(node) {
      declaration(node.declaration)
      for (const spec of node.specifiers) {
        check(spec.exported)
        if (!node.source) exportedBinding(spec.local)
      }
    },
    ExportDefaultDeclaration({ declaration: value }) {
      if (value.type === 'Identifier') {
        check(value)
        exportedBinding(value)
      } else declaration(value)
    },
    ExportAllDeclaration(node) { check(node.exported) },
  }
}
