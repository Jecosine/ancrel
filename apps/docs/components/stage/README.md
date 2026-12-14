# Showcase stage

Each frontend page uses this frame for live specimens. **Stage viewport** is independent
of **Stage view**. Desktop follows the available column. Mobile (390px) lays out a real
390 CSS px canvas with `data-ac-touch="auto"`. Its outer wrapper scrolls on smaller screens.
This tests container breakpoints, not device emulation. Verify body portals on a real
390px viewport too.

The stage reads `ac-docs:stage:<id>:viewport` after mount. Blocked storage leaves the
selection in memory for that visit. No other stage or page preference changes. Without
JavaScript, Preview and Code still switch via CSS. With `toolbar={false}` both are visible.

## Imports

```tsx
import { ShowcaseStage, ComponentGallery, GalleryCell, ShowcaseSection, StateRow } from '../stage'
import '../stage/stage.css' // already imported once by apps/docs/app/layout.tsx
```

## Exports

| Export | Purpose |
| --- | --- |
| `ShowcaseStage` (alias `Stage`) | Frame: toolbar + canvas + code panel. |
| `ComponentGallery` / `GalleryCell` | Responsive grid of variants with a caption per cell. |
| `ShowcaseSection` | Titled block (`h2` by default) for the four page sections. |
| `StateRow` | One row of a state matrix: label on the leading edge, specimens on the trailing edge. |
| `StageCanvas`, `StageCode`, `StageToolbar` | The parts, for a page that needs its own frame. |
| `StageProvider` / `useStage` | Read the stage's local theme and density from a specimen. |
| `useStageSettings` | The hook behind the toolbar; do not call it in a page. |
| Types | `ShowcaseStageProps`, `ComponentGalleryProps`, `GalleryCellProps`, `ShowcaseSectionProps`, `StateRowProps`, `StageCanvasKind`, `StageLayout`, `StageAlign`, `StageMinHeight`, `StageTheme`, `StageDensity`, `StageViewport`, `StagePlaygroundLink`. |

### `ShowcaseStageProps`

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `id` | `string` | — | Stable id. Keys the local storage and the playground link. |
| `title` | `ReactNode` | — | Shown in the toolbar and used for the region label. |
| `titleLevel` | `2 \| 3 \| 4` | — | Renders the title as a heading at that level. Omit it when the page owns the outline. |
| `children` | `ReactNode` | — | The specimens. |
| `code` | `string` | — | Adds the Code view. Omit it for a preview-only stage. |
| `codeLanguage` | `string` | `'tsx'` | Label in the code head. |
| `codeFilename` | `string` | `'App.tsx'` | Label in the code head. |
| `defaultView` | `'preview' \| 'code'` | `'preview'` | Which radio starts checked. |
| `defaultTheme` | `'dark' \| 'light'` | follows the page | Pins the stage theme on first render. |
| `defaultDensity` | `'comfortable' \| 'compact'` | follows the page | Pins the stage density on first render. |
| `canvas` | `'plain' \| 'dotted' \| 'grid' \| 'sunken'` | `'dotted'` | Ground. |
| `layout` | `'centered' \| 'wide' \| 'flush'` | `'centered'` | `centered` sizes each child to its content and centers it; `wide` fills the width; `flush` removes the padding. |
| `align` | `'center' \| 'start'` | `'center'` | Block-axis alignment. |
| `minHeight` | `'sm' \| 'md' \| 'lg'` | `'md'` | `4` / `6` / `8` rows. Ignored by `flush`. |
| `toolbar` | `boolean` | `true` | `false` renders a bare frame. |
| `playground` | `false \| { href, label? }` | `playground/<id>/` | `false` removes the link. |
| `className` | `string` | — | Appended to the frame. |

## Contracts a page must keep

1. **Do not rename the frame or canvas classes.** `.ac-docs-example` on the frame and
   `.ac-docs-demo` on the canvas are read by `apps/docs/e2e/docs.spec.ts`, and the code
   `<pre>` has to stay a **direct child** of `.ac-docs-example`. `StageCode` already does
   this; a page that writes its own `<pre>` breaks the published assertions.
2. **One stage per demo id.** The toolbar's radio group uses the stage id as its name, so
   two stages with the same id share a radio group.
3. **Accessible names in the toolbar are fixed**: `Preview`, `Code`, `Stage theme: …`,
   `Stage density: …`, `Copy source`, `Open playground ↗`. Several published assertions
   are strict on names such as `Light theme`, `Compact density`, `Open playground` and
   `status`, so do not add a control whose name contains those, and do not give the copy
   announcement a `role="status"`.
4. **The stage never writes the page preference.** Theme and density live on the canvas
   only (`data-theme` / `data-density` on `.ac-Stage-canvas`); `document.documentElement`
   keeps the Shell's values, and the stage's storage keys (`ac-docs:stage:<id>:*`) are
   separate from the Shell's (`ac-docs:theme`, `ac-docs:density`).
5. **Specimens must not set their own theme, density or type scale.** The canvas provides
   them. A specimen that hard-codes a color or a pixel size will not follow the toolbar.
6. **Real content.** A specimen list is a `Table`, a `DataTable`, a definition list or a
   `FilterBar` result — never a bare `<ul>` of strings. A segmented control is
   `<div className="ac-ButtonGroup">` around `Button`s, never a hand-rolled row.
7. **Forced states use the state attribute.** `data-state="hover" | "active" | "focus"` is
   honoured by every interactive primitive, so a state matrix can render a row without
   hovering. Do not fake a state with inline styles or a class, and do not use Radix-style
   values (`open`, `checked`, `on`, `off`). Put the attribute on the element the component
   spreads its props onto — that is the element the pseudo-class applies to, so
   `<TextInput data-state="focus" />` marks the native input and the frame's `:has()` rule
   reads it from there. `disabled`, `invalid`, `loading` and `aria-pressed` stay real props.
10. **A server component must not import `@ancrel/ui` directly.** The package entry has no
   `'use client'` and creates a context at module scope, so the RSC build fails on
   `createContext`. Import through a `'use client'` module instead — this barrel and
   `components/content/DocsTable.tsx` are both marked, and a new page-level wrapper has to
   be marked too.
8. **No theme or density switch inside an example.** The toolbar already offers both.
9. **Component CSS belongs to the component.** A page that needs a one-off arrangement
   adds a class in its own MDX/module CSS in `@layer ac.docs`; it never edits
   `packages/frontend/*/src/**/*.css`, which is shared across applications.

## What the stage already handles

- Focus: the toolbar's controls are components and draw their own single ring. The radio
  group draws its ring on the label from `:has(input:focus-visible)`, so a mouse click
  never shows one.
- Without JavaScript: the Preview/Code switch is a radio group driven by `:has()`, so it
  works in the static export before hydration. The preview is visible by default.
- Keyboard: every toolbar control is reachable in order and keeps a visible ring; the
  stage is a `role="region"` labelled `<title> stage`.
