import * as React from 'react'
import type { SafeImageProps } from './types.js'

const ImageForSource = React.forwardRef<HTMLImageElement, SafeImageProps>(
  ({ src, srcSet, alt, fallback, onLoadError, className, loading = 'lazy', decoding = 'async', ...props }, ref) => {
    const [failed, setFailed] = React.useState(false)
    const classes = ['ac-SafeImage', className].filter(Boolean).join(' ')
    if ((!src && !srcSet) || failed) {
      return (
        <span className={classes} data-ac="SafeImage" data-fallback="true" id={props.id}
          role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}>
          {fallback ?? <>
            <svg className="ac-SafeImageIcon" viewBox="0 0 16 16" fill="none" stroke="currentColor"
              aria-hidden="true" focusable="false">
              <rect x="1" y="2" width="14" height="12" rx="2" />
              <path d="m2 12 4-5 3 3 2-2 3 4" />
            </svg>
            {alt}
          </>}
        </span>
      )
    }
    return (
      <img {...props} ref={ref} src={src} srcSet={srcSet} alt={alt} loading={loading} decoding={decoding}
        data-ac="SafeImage" className={classes}
        onError={event => {
          setFailed(true)
          onLoadError?.(src || event.currentTarget.currentSrc || srcSet!)
        }} />
    )
  },
)
ImageForSource.displayName = 'ImageForSource'

// Each source gets fresh error state, including when returning to a previously failed URL.
export const SafeImage = React.forwardRef<HTMLImageElement, SafeImageProps>((props, ref) =>
  <ImageForSource key={JSON.stringify([props.src, props.srcSet])} {...props} ref={ref} />,
)
SafeImage.displayName = 'SafeImage'
