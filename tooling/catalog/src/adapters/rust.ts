import { loadBackendExport } from './backend.js'

export const loadRustExport = (directory: string) => loadBackendExport(directory, 'rust')
