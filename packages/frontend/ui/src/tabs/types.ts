import type { HTMLAttributes, ButtonHTMLAttributes, ReactNode } from 'react'

export interface TabsProps extends HTMLAttributes<HTMLDivElement> {
  value?: string
  defaultValue?: string
  onValueChange?(value: string): void
  orientation?: 'horizontal' | 'vertical'
}

export interface TabListProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode
}

export interface TabProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  value: string
}

export interface TabPanelProps extends HTMLAttributes<HTMLDivElement> {
  value: string
}
