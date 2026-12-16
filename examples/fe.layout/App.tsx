'use client'

import { useState } from 'react'
import {
  ActionBar, Button, Divider, Field, FieldGroup, Grid, Inline, Select, Stack, Surface, TextInput,
} from '@ancrel/ui'
import '@ancrel/tokens/css'
import '@ancrel/ui/styles.css'

export default function App() {
  const [name, setName] = useState('Nightly build')
  const [saved, setSaved] = useState('')

  return (
    <Surface as="section" aria-label="Job settings" tone="panel" padding="inset" radius="panel" border="hairline">
      <Stack gap="gap">
        <Inline justify="between" align="baseline">
          <strong>Job settings</strong>
          <span>3 runs this week</span>
        </Inline>
        <Divider />
        <FieldGroup title="Schedule" description="Pick how often the job runs." columns="form">
          <Field label="Name" required
            action={name ? <Button size="sm" variant="ghost" aria-label="Reset name" onClick={() => setName('')}>Reset</Button> : undefined}>
            <TextInput value={name} onChange={event => setName(event.currentTarget.value)} />
          </Field>
          <Field label="Frequency">
            <Select defaultValue="daily" options={[
              { value: 'hourly', label: 'Hourly' },
              { value: 'daily', label: 'Daily' },
              { value: 'weekly', label: 'Weekly' },
            ]} />
          </Field>
        </FieldGroup>
        <Grid columns={2} gap="snug">
          <Surface tone="sunken" padding="snug" radius="md" border="none">Queue: default</Surface>
          <Surface tone="sunken" padding="snug" radius="md" border="none">Region: eu-west</Surface>
        </Grid>
        <ActionBar divider padding="snug" justify="between">
          <span role="status">{saved}</span>
          <Inline>
            <Button>Cancel</Button>
            <Button variant="primary" onClick={() => setSaved(`Saved ${name || 'job'}.`)}>Save job</Button>
          </Inline>
        </ActionBar>
      </Stack>
    </Surface>
  )
}
