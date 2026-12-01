import { loadBackendExport } from './backend.js'

export const loadTypeScriptExport = (directory: string) => loadBackendExport(directory, 'typescript')
