'use client'

/**
 * The UI primitives, re-exported from a client module.
 *
 * `@ancrel/ui`'s entry evaluates a React context at module scope, and the server
 * component build of React does not provide `createContext`. A server component must
 * therefore not import the package directly; it imports these instead, and the table
 * still renders on the server through the client boundary.
 */
export { ShowcaseStage } from '@ancrel/workspace/showcase'
export { CodeBlock, Inline, Steps, Step, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@ancrel/ui'
