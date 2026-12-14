import type { Metadata } from 'next'
import type { ReactNode } from 'react'
import { releaseHref } from '@/lib/paths'
import { GeistSans } from 'geist/font/sans'
import { GeistMono } from 'geist/font/mono'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import '@ancrel/workspace/styles.css'
import './fonts.css'
import './styles.css'
import '../components/stage/stage.css'

export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover' } as const
export const metadata: Metadata = { icons: { icon: releaseHref('mark.svg') }, title: { default: 'Ancrel documentation', template: '%s · Ancrel' } }
const preferences = `(() => {
  const root = document.documentElement;
  let theme, density;
  try { theme = localStorage.getItem('ac-docs:theme'); density = localStorage.getItem('ac-docs:density'); } catch {}
  root.dataset.theme = ['dark', 'light'].includes(theme) ? theme : window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  root.dataset.density = density === 'compact' ? 'compact' : 'comfortable';
})();`

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="en" data-theme="dark" data-density="comfortable" suppressHydrationWarning
    className={'ac-docs-html ' + GeistSans.variable + ' ' + GeistMono.variable}>
    <head><script dangerouslySetInnerHTML={{ __html: preferences }} /></head>
    <body className="ac-docs-body">{children}</body>
  </html>
}
