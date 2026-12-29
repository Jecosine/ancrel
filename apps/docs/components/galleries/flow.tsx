'use client'

import { GalleryPreview, ShowcaseSection } from '../stage'
import { Sample } from '../playground/samples/flow'

export function FlowGallery() {
  return (
    <>
      <ShowcaseSection
        title="Release validation pipeline"
        description="Switch between orthogonal and Bezier wires, click the Deduplication pass Sub-DAG button to expand its 3-column internal graph in place, or click the Stage 5 header to split its serial rollout steps horizontally."
      >
        <GalleryPreview id="fe.flow-pipeline" title="Interactive stage pipeline">
          <Sample ariaLabel="Release validation pipeline gallery" />
        </GalleryPreview>
      </ShowcaseSection>
    </>
  )
}
