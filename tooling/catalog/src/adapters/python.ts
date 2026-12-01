import { loadBackendExport } from './backend.js'

export const loadPythonExport = (directory: string) => loadBackendExport(directory, 'python')
