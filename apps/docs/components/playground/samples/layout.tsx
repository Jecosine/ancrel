import { ActionBar, Button, Field, FieldGroup, Stack, Surface, TextInput, type StackProps } from '@ancrel/ui'

export function Sample({ gap }: Pick<StackProps, 'gap'>) {
  return <Surface padding="inset">
    <Stack gap={gap}>
      <FieldGroup title="Profile" columns="form">
        <Field label="Name"><TextInput /></Field>
        <Field label="Role" action={<Button size="sm" variant="ghost">Reset</Button>}><TextInput /></Field>
      </FieldGroup>
      <ActionBar divider padding="snug">
        <Button>Cancel</Button>
        <Button variant="primary">Save</Button>
      </ActionBar>
    </Stack>
  </Surface>
}
