export function unwrap(node) {
  while (['JSXExpressionContainer', 'TSAsExpression', 'TSSatisfiesExpression', 'TSNonNullExpression', 'TSTypeAssertion'].includes(node?.type)) {
    node = node.expression
  }
  return node
}

export function keyName(property) {
  if (!property.computed && property.key?.type === 'Identifier') return property.key.name
  return property.key?.type === 'Literal' ? property.key.value : undefined
}

function classStrings(input, check) {
  const node = unwrap(input)
  if (!node) return
  switch (node.type) {
    case 'Literal':
      if (typeof node.value === 'string') check(node, node.value)
      break
    case 'TemplateLiteral':
      check(node, node.quasis.map(part => part.value.cooked ?? part.value.raw).join('\uFFFC'))
      node.expressions.forEach(expression => classStrings(expression, check))
      break
    case 'ArrayExpression':
      node.elements.forEach(element => classStrings(element, check))
      break
    case 'ObjectExpression':
      for (const prop of node.properties) {
        if (prop.type === 'SpreadElement') classStrings(prop.argument, check)
        else if (prop.computed) classStrings(prop.key, check)
        else if (typeof keyName(prop) === 'string') check(prop.key, keyName(prop))
      }
      break
    case 'LogicalExpression':
      if (node.operator !== '&&') classStrings(node.left, check)
      classStrings(node.right, check)
      break
    case 'ConditionalExpression':
      classStrings(node.consequent, check)
      classStrings(node.alternate, check)
      break
    case 'BinaryExpression':
      if (node.operator === '+') {
        const parts = []
        function flatten(expr) {
          if (expr.type === 'BinaryExpression' && expr.operator === '+') {
            flatten(expr.left)
            flatten(expr.right)
          } else if (expr.type === 'Literal') parts.push(String(expr.value))
          else {
            parts.push('\uFFFC')
            classStrings(expr, check)
          }
        }
        flatten(node)
        check(node, parts.join(''))
      }
      break
    case 'SpreadElement':
      classStrings(node.argument, check)
      break
  }
}

function properties(node) {
  return unwrap(node)?.properties?.filter(prop => prop.type === 'Property') ?? []
}

function cvaBranches(options, check) {
  for (const prop of properties(options)) {
    if (keyName(prop) === 'variants') {
      for (const variant of properties(prop.value)) {
        for (const choice of properties(variant.value)) classStrings(choice.value, check)
      }
    }
    if (keyName(prop) === 'compoundVariants' && prop.value.type === 'ArrayExpression') {
      for (const branch of prop.value.elements) {
        for (const item of properties(branch)) {
          if (['class', 'className'].includes(keyName(item))) classStrings(item.value, check)
        }
      }
    }
  }
}

export function arbitraryValues(report) {
  const helpers = new Map([['clsx', 'clsx'], ['cva', 'cva']])
  function check(node, text) {
    const found = text.split(/\s+/).find(word => /(?:[\w-]+-\[.+\]|\[[\w-]+:[^\]]+\])/.test(word))
    if (found) report(node, 'Use a configured class in place of ' + found)
  }
  return {
    ImportDeclaration(node) {
      for (const spec of node.specifiers) {
        if (node.source.value === 'clsx' && (spec.type === 'ImportDefaultSpecifier' || spec.imported?.name === 'clsx')) helpers.set(spec.local.name, 'clsx')
        if (node.source.value === 'class-variance-authority' && spec.imported?.name === 'cva') helpers.set(spec.local.name, 'cva')
      }
    },
    JSXAttribute(node) {
      if (node.name.name === 'className') classStrings(node.value, check)
    },
    CallExpression(node) {
      const helper = helpers.get(node.callee.name)
      if (helper === 'clsx') node.arguments.forEach(arg => classStrings(arg, check))
      if (helper === 'cva') {
        classStrings(node.arguments[0], check)
        cvaBranches(node.arguments[1], check)
      }
    },
  }
}
