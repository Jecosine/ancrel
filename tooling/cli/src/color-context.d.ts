declare module '#color-context' {
  export function colorKeyword(name: string): 'color' | 'system' | undefined
  export function inForcedColors(decl: import('postcss').Declaration): boolean
}
