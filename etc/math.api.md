# @ancrel/math public API

## `.`

```json
{
  "types": "./dist/index.d.ts",
  "import": "./dist/index.js"
}
```

`types`

```ts
import { JSX } from 'react/jsx-runtime';
import type { ReactNode } from 'react';
export declare interface LatexDiagnostic {
    message: string;
    offset?: number;
}
export declare interface LatexValidationResult {
    valid: boolean;
    diagnostics: LatexDiagnostic[];
}
export declare function MathExpr({ source, display, strict, macros, fallback, ariaLabel, onSymbolInteract, bare, className }: MathExprProps): JSX.Element;
export declare interface MathExprProps {
    source: string;
    display?: boolean;
    fallback?: 'raw' | 'error' | ReactNode;
    strict?: boolean;
    ariaLabel?: string;
    macros?: Record<string, string>;
    onSymbolInteract?: (event: {
        symbol: string;
        kind: 'hover' | 'leave' | 'select';
    }) => void;
    bare?: boolean;
    className?: string;
}
export declare function validateLatex(source: string, options?: ValidateLatexOptions): LatexValidationResult;
export declare interface ValidateLatexOptions {
    mode?: 'expression' | 'prose';
    display?: boolean;
    strict?: boolean;
    macros?: Record<string, string>;
}
export {};
```

## `./styles.css`

```json
"./dist/styles.css"
```

## `./styles.unlayered.css`

```json
"./dist/styles.unlayered.css"
```
