import { readFile } from 'node:fs/promises'

const artifact = JSON.parse(await readFile(new URL('./ancrel.export.json', import.meta.url), 'utf8'))
console.log(artifact.entrypoint, artifact.contractRef)
