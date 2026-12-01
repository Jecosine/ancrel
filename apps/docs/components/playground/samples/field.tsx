import { Field, TextInput, type FieldProps } from '@ancrel/ui'

export function Sample(props: Pick<FieldProps, 'required'>) {
  return <Field {...props} label="File name"><TextInput placeholder="notes.txt" /></Field>
}
