import * as React from 'react'

export interface IconProps extends Omit<React.SVGProps<SVGSVGElement>, 'children' | 'size'> {
  /** Optional explicit icon width and height. Omit to let container slot CSS control sizing. */
  size?: 12 | 14 | 16 | 20 | 24 | number | string
  /** Stroke width in the 16×16 viewBox coordinate space. Defaults to 1.5. */
  strokeWidth?: number | string
  /** Accessible label. When provided (or when aria-label/aria-labelledby is set), renders role="img". */
  label?: string
}

export type IconNode = readonly (readonly [tag: string, attrs: Record<string, string | number>])[]

export type IconComponent = React.ForwardRefExoticComponent<IconProps & React.RefAttributes<SVGSVGElement>>

export function createIcon(displayName: string, nodes: IconNode): IconComponent {
  const Component = React.forwardRef<SVGSVGElement, IconProps>(function AncrelIcon(
    {
      size,
      strokeWidth = 1.5,
      label,
      className,
      fill = 'none',
      stroke = 'currentColor',
      strokeLinecap = 'round',
      strokeLinejoin = 'round',
      focusable = 'false',
      role,
      'aria-label': ariaLabel,
      'aria-labelledby': ariaLabelledBy,
      'aria-hidden': ariaHidden,
      ...rest
    },
    ref,
  ) {
    const resolvedLabel = label ?? ariaLabel
    const hasExplicitLabel = resolvedLabel !== undefined || ariaLabelledBy !== undefined
    const explicitHidden = ariaHidden === true || ariaHidden === 'true'
    const resolvedAriaHidden = ariaHidden !== undefined
      ? ariaHidden
      : hasExplicitLabel ? undefined : true
    const isDecorative = resolvedAriaHidden === true || resolvedAriaHidden === 'true'

    const svgProps: React.SVGProps<SVGSVGElement> & { 'data-ac'?: string } = {
      ...rest,
      ref,
      viewBox: '0 0 16 16',
      fill,
      stroke,
      strokeWidth,
      strokeLinecap,
      strokeLinejoin,
      focusable,
      className: className ? `ac-Icon ${className}` : 'ac-Icon',
      'data-ac': 'Icon',
      'aria-hidden': resolvedAriaHidden,
      'aria-label': resolvedLabel,
      'aria-labelledby': ariaLabelledBy,
      role: role ?? (explicitHidden || isDecorative ? undefined : hasExplicitLabel ? 'img' : undefined),
    }

    if (size !== undefined) {
      svgProps.width = size
      svgProps.height = size
    }

    return React.createElement(
      'svg',
      svgProps,
      ...nodes.map(([tag, attrs], index) => React.createElement(tag, { ...attrs, key: index })),
    )
  })

  Component.displayName = displayName
  return Component
}
