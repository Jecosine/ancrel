import { readFileSync, realpathSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import ts from 'typescript'
import { within } from '../descriptor.js'
import type { ComponentApi, ComponentRef, LibraryApi, LibraryRef, RegistryProp } from '../types.js'

interface Manifest { name: string; version: string; exports: Record<string, unknown> }

function declarationTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value.endsWith('.d.ts') ? value : undefined
  if (!value || typeof value !== 'object') return
  const conditions = value as Record<string, unknown>
  return declarationTarget(conditions.types) ?? declarationTarget(conditions.import) ?? declarationTarget(conditions.default)
}

function readModule(entry: string, directory: string, dist: string) {
  const options: ts.CompilerOptions = {
    strict: true, module: ts.ModuleKind.NodeNext, moduleResolution: ts.ModuleResolutionKind.NodeNext,
    target: ts.ScriptTarget.ES2022, types: [], noEmit: true,
  }
  const host = ts.createCompilerHost(options, true)
  const getSourceFile = host.getSourceFile.bind(host)
  host.getSourceFile = (path, ...args) => {
    const file = ts.sys.realpath?.(path) ?? path
    if (!/\.d\.[cm]?ts$/.test(file) ||
        (within(directory, file) && !within(dist, file) && !within(join(directory, 'node_modules'), file))) {
      throw new Error(`Expected a built declaration, got ${file}`)
    }
    return getSourceFile(path, ...args)
  }
  const program = ts.createProgram([entry], options, host)
  const source = program.getSourceFile(entry)
  const checker = program.getTypeChecker()
  const module = source && checker.getSymbolAtLocation(source)
  if (!module) throw new Error(`Missing declaration module: ${entry}`)
  for (const file of program.getSourceFiles().filter(f => within(dist, f.fileName))) {
    const error = [...program.getSyntacticDiagnostics(file), ...program.getSemanticDiagnostics(file)][0]
    if (error) throw new Error(`${file.fileName}: ${ts.flattenDiagnosticMessageText(error.messageText, '\n')}`)
  }
  const symbols = new Map(checker.getExportsOfModule(module).map(s => [s.name, s]))
  return { checker, symbols }
}

/** Split only top-level unions. Pipes in callbacks, type arguments and strings belong to the member. */
function mergeOverloadTypes(types: Set<string>): string {
  const members = new Map<string, string>()
  for (const text of types) {
    const source = ts.createSourceFile('prop.ts', 'type Prop = ' + text, ts.ScriptTarget.Latest)
    const alias = source.statements[0] as ts.TypeAliasDeclaration
    function collect(node: ts.TypeNode) {
      if (ts.isParenthesizedTypeNode(node)) return collect(node.type)
      if (ts.isUnionTypeNode(node)) return node.types.forEach(collect)
      const value = node.getText(source)
      const key = ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)
        ? JSON.stringify(node.literal.text) : value
      const wrap = ts.isFunctionTypeNode(node) || ts.isConstructorTypeNode(node) || ts.isConditionalTypeNode(node)
      if (!members.has(key)) members.set(key, wrap ? '(' + value + ')' : value)
    }
    collect(alias.type)
  }
  return [...members.values()].join(' | ')
}

function propsOf(checker: ts.TypeChecker, symbol: ts.Symbol, decl: ts.Declaration, dist: string): RegistryProp[] {
  const signatures = checker.getTypeOfSymbolAtLocation(symbol, decl).getCallSignatures()
  if (!signatures.length) throw new Error(`${symbol.name} has no component call signature`)
  const variants = signatures.flatMap(signature => {
    const parameter = signature.getParameters()[0]
    if (!parameter) return [undefined]
    const type = checker.getTypeOfSymbolAtLocation(parameter, decl)
    return type.isUnion() ? type.types : [type]
  })
  const props = new Map<string, { types: Set<string>; requiredIn: number; default?: string }>()
  for (const variant of variants) {
    if (!variant) continue
    for (const prop of checker.getPropertiesOfType(variant)) {
      const entry = props.get(prop.name) ?? { types: new Set<string>(), requiredIn: 0 }
      const node = prop.valueDeclaration ?? prop.declarations?.[0]
      const raw = node && within(dist, node.getSourceFile().fileName) && ts.isPropertySignature(node) && node.type
      const type = raw ? raw.getText() : checker.typeToString(checker.getTypeOfSymbolAtLocation(prop, decl),
        decl, ts.TypeFormatFlags.NoTruncation)
      // The checker can qualify an inferred type with the absolute declaration path.
      entry.types.add(type.replace(/\bimport\((["'])(?:\/|[A-Za-z]:[\\/])[^"']*\1\)\./g, ''))
      if (!(prop.flags & ts.SymbolFlags.Optional)) entry.requiredIn++
      const tag = prop.getJsDocTags(checker).find(tag => tag.name === 'default')
      if (tag) entry.default = ts.displayPartsToString(tag.text)
      props.set(prop.name, entry)
    }
  }
  return Array.from(props.keys()).sort().map(name => {
    const prop = props.get(name)!
    // Keep single-signature declarations and identical overloads verbatim.
    const type = signatures.length > 1 && prop.types.size > 1
      ? mergeOverloadTypes(prop.types) : [...prop.types].join(' | ')
    return { name, type, required: prop.requiredIn === variants.length,
      ...(prop.default !== undefined ? { default: prop.default } : {}) }
  })
}

interface Extraction<A> { api: A; declaration: string; version: string }
export interface ApiExtractor {
  (directory: string, reference: ComponentRef): Extraction<ComponentApi>
  (directory: string, reference: LibraryRef): Extraction<LibraryApi>
}

/** Keep compiler programs for the duration of one release build. */
export function createApiExtractor(): ApiExtractor {
  const modules = new Map<string, ReturnType<typeof readModule>>()
  function extract(directory: string, ref: ComponentRef): Extraction<ComponentApi>
  function extract(directory: string, ref: LibraryRef): Extraction<LibraryApi>
  function extract(packageDir: string, ref: ComponentRef | LibraryRef): Extraction<ComponentApi | LibraryApi> {
    const directory = realpathSync(packageDir)
    const manifest: Manifest = JSON.parse(readFileSync(join(directory, 'package.json'), 'utf8'))
    if (ref.importPath !== manifest.name && !ref.importPath.startsWith(manifest.name + '/')) {
      throw new Error(`${ref.importPath} does not belong to ${manifest.name}`)
    }
    const subpath = '.' + ref.importPath.slice(manifest.name.length)
    if (!manifest.version) throw new Error(`Missing package version in ${directory}`)
    const target = declarationTarget(manifest.exports[subpath])
    if (!target) throw new Error(`No exported types for ${ref.importPath}`)
    const dist = join(directory, 'dist')
    const entry = realpathSync(resolve(directory, target))
    if (!within(dist, entry)) throw new Error(`Expected a declaration inside dist: ${entry}`)
    const module = modules.get(entry) ?? readModule(entry, directory, dist)
    modules.set(entry, module)
    function lookup(name: string) {
      const exported = module.symbols.get(name)
      if (!exported) throw new Error(`${ref.importPath} does not export ${name} (${entry})`)
      const symbol = exported.flags & ts.SymbolFlags.Alias ? module.checker.getAliasedSymbol(exported) : exported
      const declaration = symbol.valueDeclaration ?? symbol.declarations?.[0]
      if (!declaration) throw new Error(`Unresolved declaration for ${name} (${entry})`)
      return { symbol, declaration }
    }
    const typeRef = (file: string) => `api/${manifest.name.split('/').at(-1)}/${relative(dist, file).split(sep).join('/')}`
    if ('symbols' in ref) {
      ref.symbols.forEach(lookup)
      return { version: manifest.version, declaration: entry, api: { ...ref, typeRef: typeRef(entry) } }
    }
    const { symbol, declaration } = lookup(ref.symbol)
    const file = declaration.getSourceFile().fileName
    if (!within(dist, file)) throw new Error(`Component ${ref.symbol} is declared outside ${dist}`)
    const props = propsOf(module.checker, symbol, declaration, dist)
    return { version: manifest.version, declaration: file, api: { ...ref, typeRef: typeRef(file), props } }
  }
  return extract
}

export function extractApi(directory: string, ref: ComponentRef): Extraction<ComponentApi>
export function extractApi(directory: string, ref: LibraryRef): Extraction<LibraryApi>
export function extractApi(directory: string, ref: ComponentRef | LibraryRef) {
  const extract = createApiExtractor()
  return 'symbol' in ref ? extract(directory, ref) : extract(directory, ref)
}
