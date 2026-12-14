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
  step?: ReactNode
  children: ReactNode
  aside?: ReactNode
}

export function Step({ title, step, children, aside }: StepProps) {
  return <li className="ac-Step" data-ac="Step">
    <span className="ac-Step-marker">{step}</span>
    <div className="ac-Step-prose"><h3 className="ac-Step-title">{title}</h3>{children}</div>
    {aside != null && <div className="ac-Step-aside">{aside}</div>}
  </li>
}
