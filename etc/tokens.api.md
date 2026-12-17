# @ancrel/tokens public API

## `.`

```json
{
  "types": "./dist/index.d.ts",
  "import": "./dist/index.js"
}
```

`types`

```ts
export declare type Accent = 'mono' | 'teal' | 'indigo' | 'amber' | 'rose';
export declare const ACCENTS: readonly Accent[];
export declare type Appearance = 'crisp' | 'soft';
export declare const APPEARANCES: readonly Appearance[];
export declare type CompTokenPath = 'comp.drawer.maxWidth' | 'comp.editorial.navigationWidth' | 'comp.editorial.outlineWidth' | 'comp.editorial.readingWidth' | 'comp.model.pickerRowHeight' | 'comp.model.pickerSearchHeight' | 'comp.model.pickerWidth' | 'comp.rail.width' | 'comp.showcase.mobileWidth' | 'comp.split.handle.hitArea' | 'comp.split.handle.size';
export declare function cssVar(path: SysTokenPath | CompTokenPath): `var(--ac-${string})`;
export declare function cssVarName(path: SysTokenPath | CompTokenPath): `--ac-${string}`;
export declare const DEFAULT_CONTEXT: {
    theme: 'dark';
    density: 'comfortable';
};
export declare const DENSITIES: readonly Density[];
export declare type Density = 'compact' | 'comfortable' | 'spacious';
export declare type SysTokenPath = 'sys.accent.ink' | 'sys.accent.onSolid' | 'sys.accent.ring' | 'sys.accent.soft' | 'sys.accent.softHover' | 'sys.accent.solid' | 'sys.accent.solidHover' | 'sys.action.accent' | 'sys.action.accentHover' | 'sys.action.accentInk' | 'sys.action.focus' | 'sys.action.focusRing' | 'sys.action.hover' | 'sys.action.pressed' | 'sys.action.selected' | 'sys.border.choice' | 'sys.border.control' | 'sys.border.controlHover' | 'sys.border.default' | 'sys.border.divider' | 'sys.border.field' | 'sys.border.fieldHover' | 'sys.border.hairline' | 'sys.border.subtle' | 'sys.checkbox.radius' | 'sys.diff.add.bg' | 'sys.diff.add.fg' | 'sys.diff.gutter' | 'sys.diff.remove.bg' | 'sys.diff.remove.fg' | 'sys.elevation.card' | 'sys.elevation.overlay' | 'sys.elevation.raised' | 'sys.elevation.scrim' | 'sys.fill.soft' | 'sys.fill.softActive' | 'sys.fill.softHover' | 'sys.ink.disabled' | 'sys.ink.inverse' | 'sys.ink.muted' | 'sys.ink.primary' | 'sys.ink.secondary' | 'sys.ink.section' | 'sys.layer.base' | 'sys.layer.modal' | 'sys.layer.popover' | 'sys.layer.sticky' | 'sys.motion.easing' | 'sys.motion.fast' | 'sys.motion.normal' | 'sys.motion.slow' | 'sys.radius.control' | 'sys.radius.lg' | 'sys.radius.md' | 'sys.radius.panel' | 'sys.radius.pill' | 'sys.radius.sm' | 'sys.radius.xl' | 'sys.shadow.control' | 'sys.shadow.modal' | 'sys.shadow.popover' | 'sys.shadow.soft' | 'sys.size.badge' | 'sys.size.chip' | 'sys.size.control' | 'sys.size.controlLg' | 'sys.size.controlSm' | 'sys.size.hitTarget' | 'sys.size.icon' | 'sys.size.row' | 'sys.size.titleBar' | 'sys.space.fieldInset' | 'sys.space.gap' | 'sys.space.hair' | 'sys.space.inset' | 'sys.space.section' | 'sys.space.snug' | 'sys.space.tight' | 'sys.status.danger.bg' | 'sys.status.danger.border' | 'sys.status.danger.dot' | 'sys.status.danger.fg' | 'sys.status.info.bg' | 'sys.status.info.border' | 'sys.status.info.dot' | 'sys.status.info.fg' | 'sys.status.success.bg' | 'sys.status.success.border' | 'sys.status.success.dot' | 'sys.status.success.fg' | 'sys.status.warning.bg' | 'sys.status.warning.border' | 'sys.status.warning.dot' | 'sys.status.warning.fg' | 'sys.surface.canvas' | 'sys.surface.choice' | 'sys.surface.choiceHover' | 'sys.surface.chrome' | 'sys.surface.control' | 'sys.surface.overlay' | 'sys.surface.panel' | 'sys.surface.raised' | 'sys.surface.sunken' | 'sys.type.body.lineHeight' | 'sys.type.body.size' | 'sys.type.body.weight' | 'sys.type.code.lineHeight' | 'sys.type.code.size' | 'sys.type.code.weight' | 'sys.type.family.mono' | 'sys.type.family.sans' | 'sys.type.heading.1.lineHeight' | 'sys.type.heading.1.size' | 'sys.type.heading.1.weight' | 'sys.type.heading.2.lineHeight' | 'sys.type.heading.2.size' | 'sys.type.heading.2.weight' | 'sys.type.heading.3.lineHeight' | 'sys.type.heading.3.size' | 'sys.type.heading.3.weight' | 'sys.type.label.lineHeight' | 'sys.type.label.size' | 'sys.type.label.weight' | 'sys.type.meta.lineHeight' | 'sys.type.meta.size' | 'sys.type.meta.weight' | 'sys.type.numeric' | 'sys.type.ui.lineHeight' | 'sys.type.ui.size' | 'sys.type.ui.weight';
export declare type Theme = 'dark' | 'light';
export declare const THEMES: readonly Theme[];
export declare const tokenIndex: readonly TokenIndexEntry[];
export declare interface TokenIndexEntry {
    path: string;
    cssVar: `--ac-${string}`;
    type: 'color' | 'dimension' | 'duration' | 'fontFamily' | 'fontWeight' | 'number' | 'shadow' | 'cubicBezier';
    values: Record<`${Theme}/${Density}`, string>;
}
export {};
```

## `./allowlist.json`

```json
"./dist/allowlist.json"
```

## `./css`

```json
"./dist/css/tokens.css"
```

## `./css/compat-dark-class.css`

```json
"./dist/css/compat-dark-class.css"
```

## `./dtcg/*.json`

```json
"./dist/dtcg/*.json"
```

## `./tailwind-v3`

```json
{
  "import": {
    "types": "./dist/tailwind/v3-preset.d.ts",
    "default": "./dist/tailwind/v3-preset.js"
  },
  "require": {
    "types": "./dist/tailwind/v3-preset.d.cts",
    "default": "./dist/tailwind/v3-preset.cjs"
  }
}
```

`import/types`

```ts
declare const preset: {
    theme: {
        extend: {
            colors: {
                ac: {
                    panel: string;
                };
            };
            spacing: {
                "ac-inset": string;
            };
        };
    };
};
export default preset;
export {};
```

`require/types`

```ts
declare const preset: {
    theme: {
        extend: {
            colors: {
                ac: {
                    panel: string;
                };
            };
            spacing: {
                "ac-inset": string;
            };
        };
    };
};
export = preset;
```

## `./tailwind-v4.css`

```json
"./dist/tailwind/v4.css"
```
