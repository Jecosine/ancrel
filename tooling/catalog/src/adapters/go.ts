import { loadBackendExport } from './backend.js'

export const loadGoExport = (directory: string) => loadBackendExport(directory, 'go')
