import type { HTMLAttributes, ReactNode } from 'react'

/** Token-only spacing scale shared by every layout primitive's `gap`. */
export type LayoutGap = 'none' | 'hair' | 'tight' | 'snug' | 'inset' | 'gap' | 'section'

/** Token-only spacing scale shared by every layout primitive's `padding`. */
export type LayoutPadding = 'none' | 'tight' | 'snug' | 'inset' | 'section'

export type LayoutAlign = 'start' | 'center' | 'end' | 'stretch' | 'baseline'

export type LayoutJustify = 'start' | 'center' | 'end' | 'between'

/** The limited set of semantic tags a layout primitive may render as. No `asChild`
 *  polymorphism: a fixed enum keeps the primitive from becoming a second Box API. */
export type LayoutAs =
  | 'div' | 'span' | 'section' | 'article' | 'aside' | 'header' | 'footer'
  | 'form' | 'fieldset' | 'nav' | 'ul' | 'ol' | 'li'

export interface StackProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: LayoutAs
  /** @default 'gap' */
  gap?: LayoutGap
  align?: Exclude<LayoutAlign, 'baseline'>
  /** @default 'none' */
  padding?: LayoutPadding
  children?: ReactNode
}

export interface InlineProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: LayoutAs
  /** @default 'snug' */
  gap?: LayoutGap
  /** @default 'center' */
  align?: LayoutAlign
  /** @default 'start' */
  justify?: LayoutJustify
  /** @default true */
  wrap?: boolean
  /** @default 'none' */
  padding?: LayoutPadding
  children?: ReactNode
}

export type GridColumns = 1 | 2 | 3 | 4 | 'auto'
export type GridMinColumn = 'control' | 'field' | 'card'

export interface GridProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: 'div' | 'ul' | 'ol'
  /** @default 'auto' */
  columns?: GridColumns
  /** Only consumed when `columns` is `'auto'`. @default 'field' */
  minColumn?: GridMinColumn
  /** @default 'gap' */
  gap?: LayoutGap
  align?: LayoutAlign
  /** @default 'none' */
  padding?: LayoutPadding
  children?: ReactNode
}

export type SurfaceTone = 'panel' | 'sunken' | 'canvas'
export type SurfaceRadius = 'none' | 'sm' | 'md' | 'panel'
export type SurfaceBorder = 'none' | 'hairline' | 'control'

export interface SurfaceProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: LayoutAs
  /** @default 'panel' */
  tone?: SurfaceTone
  /** @default 'inset' */
  padding?: LayoutPadding
  /** @default 'panel' */
  radius?: SurfaceRadius
  /** @default 'hairline' */
  border?: SurfaceBorder
  children?: ReactNode
}

export interface DividerProps extends Omit<HTMLAttributes<HTMLHRElement>, 'children'> {
  /** @default 'horizontal' */
  orientation?: 'horizontal' | 'vertical'
  /** When true, the divider is presentational only (`role="presentation"`,
   *  `aria-hidden`); otherwise it keeps the native `<hr>` separator semantics.
   *  @default true */
  decorative?: boolean
}

export interface ActionBarProps extends Omit<HTMLAttributes<HTMLElement>, 'children'> {
  as?: 'div' | 'footer' | 'header'
  /** @default 'end' */
  justify?: LayoutJustify
  /** @default true */
  wrap?: boolean
  /** @default 'snug' */
  gap?: LayoutGap
  /** @default 'none' */
  padding?: LayoutPadding
  /** Renders a hairline divider on the leading edge (top for a horizontal bar). */
  divider?: boolean
  children?: ReactNode
}

export interface FieldGroupProps extends Omit<HTMLAttributes<HTMLElement>, 'children' | 'title'> {
  /** @default 'fieldset' when `title` is set, otherwise `'div'` */
  as?: 'fieldset' | 'div'
  title?: ReactNode
  description?: ReactNode
  /** @default 'gap' */
  gap?: LayoutGap
  /** `'form'` lays fields out in a single column until the group is at least 45rem
   *  wide, then switches to two. @default 1 */
  columns?: 1 | 'form'
  children: ReactNode
}
