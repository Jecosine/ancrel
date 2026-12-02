import { serve } from '../../../tooling/catalog/dist/verify/serve.js'

await serve(undefined, Number(process.env.ANCREL_E2E_PORT || 4174))
