import projects from '../../../../../examples/showcase-build-log/data.json'
import { Workbench } from '@/components/showcase/Workbench'
import './workbench.css'

export const metadata = { title: 'Build Log & Diff Workbench' }
export default function Page() { return <Workbench projects={projects} /> }
