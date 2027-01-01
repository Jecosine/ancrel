import {
  Check as CheckIcon,
  ChevronDown,
  RefreshCw,
  Search as SearchIcon,
} from '@ancrel/icons'
import {
  Braces,
  Brain,
  Eye,
  Network,
  Star as StarOutline,
  StarFilled,
  Wrench,
  Zap,
} from '@ancrel/icons/model'

export const Chevron = () => <ChevronDown className="ac-ModelIcon" />
export const Search = () => <SearchIcon className="ac-ModelIcon" />
export const Refresh = () => <RefreshCw className="ac-ModelIcon" />
export const Check = () => <CheckIcon className="ac-ModelIcon" />
export const Star = ({ filled }: { filled?: boolean }) =>
  filled ? <StarFilled className="ac-ModelIcon" /> : <StarOutline className="ac-ModelIcon" />

export const capabilityIcons = {
  reasoning: Brain,
  tools: Wrench,
  vision: Eye,
  streaming: Zap,
  jsonOutput: Braces,
  embedding: Network,
} as const

export const CapabilityIcon = ({ kind }: { kind: keyof typeof capabilityIcons }) => {
  const Icon = capabilityIcons[kind]
  return <Icon className="ac-ModelIcon" />
}
