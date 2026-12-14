import { useId, useState } from 'react'
import { PageOutline } from '@ancrel/workspace'

export function Sample({ title }: { title: string }) {
  const prefix = useId()
  const items = ['Install', 'Test'].map(name => ({ id: prefix + name, title: name }))
  const [active, select] = useState(items[0].id)
  return <>
    <PageOutline title={title} items={items} activeId={active}
      onSelectItem={(item, event) => { event.preventDefault(); select(item.id) }} />
    {items.map(item => <p key={item.id} id={item.id} hidden={active !== item.id}>{item.title} the package.</p>)}
  </>
}
