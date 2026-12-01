import preset from '@ancrel/tokens/tailwind-v3'

export default {
  presets: [preset],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  darkMode: 'class',
  corePlugins: { preflight: true },
}
