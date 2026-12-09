import { forwardRef, type SVGProps } from 'react'

type BrandIconProps = SVGProps<SVGSVGElement> & { title?: string; titleId?: string }

function createBrandIcon(kind: 'openai' | 'bailian') {
  return forwardRef<SVGSVGElement, BrandIconProps>(function FlatBrandIcon({ title, titleId, ...props }, ref) {
    return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" data-slot="icon" aria-hidden={title ? undefined : true} aria-labelledby={title ? titleId : undefined} {...props}>
      {title && <title id={titleId}>{title}</title>}
      {kind === 'openai'
        ? Array.from({ length: 6 }, (_, index) => <rect key={index} x="9.4" y="2.3" width="7.2" height="11.8" rx="3.6" transform={`rotate(${index * 60} 12 12)`} />)
        : <>{Array.from({ length: 4 }, (_, index) => <path key={index} d="M12 3C18 0 23 6 18 10.5L13.2 14 10.2 10.5Z" transform={`rotate(${index * 90} 12 12)`} />)}<circle cx="12" cy="12" r="2.2" /></>}
    </svg>
  })
}

export const FlatOpenAIIcon = createBrandIcon('openai')
export const FlatBailianIcon = createBrandIcon('bailian')
