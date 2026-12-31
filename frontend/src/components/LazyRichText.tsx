import { lazy, Suspense, type ComponentProps } from 'react'

const RichText = lazy(() => import('./RichText'))

/** Shows the plain text until the renderer has arrived. */
export function LazyRichText(props: ComponentProps<typeof RichText>) {
  return (
    <Suspense fallback={<span className="block whitespace-pre-wrap">{props.text}</span>}>
      <RichText {...props} />
    </Suspense>
  )
}
