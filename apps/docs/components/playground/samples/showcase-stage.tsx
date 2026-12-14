import { Button } from '@ancrel/ui'
import { ShowcaseStage, type ShowcaseStageProps } from '@ancrel/workspace/showcase'

export function Sample(props: Pick<ShowcaseStageProps, 'defaultView' | 'showThemeControl' | 'showDensityControl'>) {
  return <ShowcaseStage {...props} code="<Button>Save</Button>" language="tsx">
    <Button>Save</Button>
  </ShowcaseStage>
}
