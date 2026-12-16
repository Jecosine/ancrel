import { Inline, Stack } from '@ancrel/ui'
import type { ReactNode } from 'react'

export interface ShowcaseSectionProps {
  title: ReactNode
  description?: ReactNode
  children: ReactNode
  /** Heading level of the title. Component pages use `h2` for their four sections. */
  headingLevel?: 2 | 3 | 4
  /** Controls rendered on the trailing edge of the header, e.g. a state filter. */
  actions?: ReactNode
  id?: string
  className?: string
}

/**
 * A titled block inside a component page: variants, states, compositions. It only owns
 * spacing and the heading, so the stage canvas stays the single framed surface.
 */
export function ShowcaseSection({ title, description, children, headingLevel = 2, actions, id, className }: ShowcaseSectionProps) {
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 3 ? 'h3' : 'h4'
  return <Stack as="section" gap="inset" className={['ac-Stage-section', className].filter(Boolean).join(' ')} id={id}>
    <Inline as="header" align="baseline">
      <Heading className="ac-Stage-sectionTitle">{title}</Heading>
      {actions != null && <div className="ac-Stage-sectionActions">{actions}</div>}
    </Inline>
    {description != null && <p className="ac-Stage-sectionDescription">{description}</p>}
    {children}
  </Stack>
}
