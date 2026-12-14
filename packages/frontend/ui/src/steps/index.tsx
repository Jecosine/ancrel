import type { ReactNode } from 'react'

export interface StepsProps {
  layout?: 'stack' | 'split'
  children: ReactNode
}

export function Steps({ layout = 'stack', children }: StepsProps) {
  return <ol className="ac-Steps" data-ac="Steps" data-layout={layout}>{children}</ol>
}

export interface StepProps {
  title: ReactNode
  headingLevel?: 2 | 3 | 4
  titleId?: string
  step?: ReactNode
  children: ReactNode
  aside?: ReactNode
}

export function Step({ title, step, children, aside, headingLevel = 3, titleId }: StepProps) {
  const Heading = headingLevel === 2 ? 'h2' : headingLevel === 4 ? 'h4' : 'h3'
  return <li className="ac-Step" data-ac="Step">
    <span className="ac-Step-marker">{step}</span>
    <div className="ac-Step-prose"><Heading id={titleId} className="ac-Step-title">{title}</Heading>{children}</div>
    {aside != null && <div className="ac-Step-aside">{aside}</div>}
  </li>
}
