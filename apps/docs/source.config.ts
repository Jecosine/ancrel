import { defineCollections, defineConfig, frontmatterSchema } from 'fumadocs-mdx/config'
import { editorial } from './lib/editorial'
import remarkGfm from 'remark-gfm'
import { z } from 'zod'

const schema = frontmatterSchema.partial({ title: true }).extend({ status: z.string().optional() })

export const documents = defineCollections({
  type: 'doc',
  dir: '../../content',
  schema: ({ source }) => schema.transform(metadata => ({
    ...metadata,
    includes: Array.from(source.matchAll(/^<Include\s+path=["']([^"']+)["']\s*\/>/gm), match => match[1]),
    language: /[\u3400-\u9fff]/.test(metadata.title ?? '') || /[\u3400-\u9fff]/.test(source.slice(0, 400)) ? 'zh-Hans' : 'en',
  })),
})
export const expectations = defineCollections({ type: 'doc', dir: '../../examples', files: ['*/expected.md'], schema })

export default defineConfig({
  mdxOptions: { preset: 'minimal', remarkPlugins: [remarkGfm, editorial] },
})
