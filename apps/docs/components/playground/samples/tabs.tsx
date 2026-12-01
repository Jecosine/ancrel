import { Tabs, Tab, TabList, TabPanel, type TabsProps } from '@ancrel/ui'

export function Sample({ orientation }: Pick<TabsProps, 'orientation'>) {
  return <Tabs orientation={orientation} defaultValue="summary">
    <TabList aria-label="Build view"><Tab value="summary">Summary</Tab><Tab value="log">Log</Tab></TabList>
    <TabPanel value="summary">24 checks passed.</TabPanel><TabPanel value="log">Archive uploaded.</TabPanel>
  </Tabs>
}
