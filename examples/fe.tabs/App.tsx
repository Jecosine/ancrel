'use client'

import { useState } from 'react'
import {
  Button, StatusBadge, Tab, TabList, TabPanel, Tabs,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'
import './example.css'

interface Check {
  name: string
  duration: string
  status: 'success' | 'warning'
  label: string
}

interface Artifact {
  name: string
  size: string
  digest: string
}

const checks: Check[] = [
  { name: 'Type check', duration: '1m 12s', status: 'success', label: 'Passed' },
  { name: 'Unit tests', duration: '3m 04s', status: 'success', label: 'Passed' },
  { name: 'Bundle budget', duration: '0m 41s', status: 'warning', label: 'Near limit' },
]

const artifacts: Artifact[] = [
  { name: 'docs-static.tar.gz', size: '4.8 MB', digest: 'sha256:9f2c41ab' },
  { name: 'search-index.json', size: '612 KB', digest: 'sha256:0c7ed302' },
  { name: 'registry.json', size: '48 KB', digest: 'sha256:6ba17f55' },
]

export default function App() {
  const [view, setView] = useState('checks')
  return (
    <Tabs value={view} onValueChange={setView}>
      <TabList aria-label="Release 0.4.3" className="ac-TabsExample-list">
        <Tab value="summary">Summary</Tab>
        <Tab value="checks">Checks</Tab>
        <Tab value="artifacts">Artifacts</Tab>
        <Tab value="rollback" disabled>Rollback</Tab>
      </TabList>
      <TabPanel value="summary">
        <p>Release 0.4.3 republishes the component pages with the shared gallery layout.</p>
        <Button variant="primary">Promote to production</Button>
      </TabPanel>
      <TabPanel value="checks">
        <Table caption="Release checks" className="ac-TabsExample-table">
          <TableHeader>
            <TableRow>
              <TableHead>Check</TableHead>
              <TableHead>Status</TableHead>
              <TableHead numeric>Duration</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {checks.map(check => (
              <TableRow key={check.name}>
                <TableHead scope="row">{check.name}</TableHead>
                <TableCell><StatusBadge className="ac-StatusBadgeExample-content" status={check.status} label={check.label} /></TableCell>
                <TableCell numeric mono>{check.duration}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TabPanel>
      <TabPanel value="artifacts">
        <Table caption="Published artifacts">
          <TableHeader>
            <TableRow>
              <TableHead>File</TableHead>
              <TableHead>Digest</TableHead>
              <TableHead numeric>Size</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {artifacts.map(artifact => (
              <TableRow key={artifact.name}>
                <TableHead scope="row">{artifact.name}</TableHead>
                <TableCell mono>{artifact.digest}</TableCell>
                <TableCell numeric mono>{artifact.size}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TabPanel>
      <TabPanel value="rollback">Rollback stays unavailable until the release finishes deploying.</TabPanel>
    </Tabs>
  )
}
