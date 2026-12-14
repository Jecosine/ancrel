import { Steps, Step, CodeBlock, type StepsProps } from '@ancrel/ui'

export function Sample({ layout }: Pick<StepsProps, 'layout'>) {
  return <Steps layout={layout}>
    <Step title="Install" aside={<CodeBlock code="pnpm install" tone="contrast" />}>Install the locked dependencies.</Step>
    <Step title="Test" aside={<CodeBlock code="pnpm test" tone="contrast" />}>Check the test report.</Step>
  </Steps>
}
