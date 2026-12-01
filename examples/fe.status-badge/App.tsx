import { StatusBadge, type Status } from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

const checks: { name: string; status: Status; label: string }[] = [
  { name: 'Spelling', status: 'success', label: 'Passed' },
  { name: 'Images', status: 'warning', label: 'Needs review' },
  { name: 'Links', status: 'danger', label: 'Failed' },
  { name: 'Index', status: 'info', label: 'In progress' },
  { name: 'Preview', status: 'neutral', label: 'Waiting' },
]

export default function App() {
  return (
    <ul aria-label="Publication checks">
      {checks.map(check => (
        <li key={check.name}>{check.name}{' '}<StatusBadge status={check.status} label={check.label} /></li>
      ))}
    </ul>
  )
}
