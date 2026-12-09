import { forwardRef, useContext, useId, type SVGProps } from 'react'
import { getControlGlyph, type IconMaterials } from './ControlGlyphs'
import { getObjectGlyph } from './ObjectGlyphs'
import { FlatIconContext, flatIcons } from './FlatIconContext'
import '../../styles/icons.css'

export type IconProps = SVGProps<SVGSVGElement> & { title?: string; titleId?: string }
export { FlatIconProvider, SculptedIconProvider } from './FlatIconContext'

/** Flat UI icons by default; diagram objects can explicitly use 3D materials. */
function createIcon(name: keyof typeof flatIcons, brand = false) {
  const Icon = forwardRef<SVGSVGElement, IconProps>(function AppIcon({ title, titleId, className = '', ...props }, ref) {
    const uid = `k3${useId().replace(/:/g, '')}`
    const flat = useContext(FlatIconContext)
    const control = name !== 'ArrowUpTrayIcon' && /^(Arrow|Arrows|Bars|CheckIcon|Chevron|Minus|Pause|Play|Plus|Stop|XMark|Cursor)/.test(name)
    const FlatIcon = flatIcons[name]
    // Playback, navigation and action glyphs stay flat even inside a demo.
    if (flat || control) return <FlatIcon ref={ref} title={title} titleId={titleId || `${uid}-title`} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} data-icon={name} className={`icon-flat ${className}`.trim()} {...props} />
    const fill = (surface: string) => `url(#${uid}-${surface})`
    // Colored enamel faces, dark side walls and narrow bevels share one light.
    // Every mounted occurrence owns its gradient IDs, including repeated icons.
    const m: IconMaterials = {
      front: fill('front'), side: fill('side'), edge: fill('edge'),
      accent: fill('accent'), inset: control ? 'var(--icon-detail, #33382e)' : 'var(--icon-object-inset, #596576)',
      shine: 'var(--icon-highlight, #fffef7)',
    }
    const glyph = getControlGlyph(name, m) ?? getObjectGlyph(name, m)
    const labelId = titleId || `${uid}-title`
    return <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 64 64" fill="none" data-slot="icon" data-icon={name} aria-hidden={title ? undefined : true} aria-labelledby={title ? labelId : undefined} role={title ? 'img' : undefined} className={`icon-3d icon-3d--${name.replace(/Icon$/, '').toLowerCase()} icon-3d--${control ? 'control' : 'object'}${brand ? ' icon-3d--brand' : ''} ${className}`.trim()} {...props}>
      {title && <title id={labelId}>{title}</title>}
      <defs>
        <linearGradient id={`${uid}-front`} x1="15" y1="7" x2="47" y2="53" gradientUnits="userSpaceOnUse">
          <stop stopColor={control ? 'var(--icon-front-light)' : 'var(--icon-object-light)'} />
          <stop offset=".24" stopColor={control ? 'var(--icon-front-mid)' : 'var(--icon-object-mid)'} />
          <stop offset=".7" stopColor={control ? 'var(--icon-front-dark)' : 'var(--icon-object-dark)'} />
          <stop offset="1" stopColor={control ? 'var(--icon-side)' : 'var(--icon-object-side-light)'} />
        </linearGradient>
        <linearGradient id={`${uid}-side`} x1="12" y1="20" x2="53" y2="57" gradientUnits="userSpaceOnUse"><stop stopColor={control ? 'var(--icon-side, #757e6e)' : 'var(--icon-object-side-light, #8c9aab)'} /><stop offset="1" stopColor={control ? 'var(--icon-detail, #303a2d)' : 'var(--icon-object-side-dark, #53647b)'} /></linearGradient>
        <linearGradient id={`${uid}-edge`} x1="14" y1="9" x2="44" y2="55" gradientUnits="userSpaceOnUse"><stop stopColor={control ? 'var(--icon-edge)' : 'var(--icon-object-light)'} /><stop offset=".45" stopColor={control ? 'var(--icon-front-mid)' : 'var(--icon-object-mid)'} /><stop offset="1" stopColor={control ? 'var(--icon-side)' : 'var(--icon-object-side-dark)'} /></linearGradient>
        <linearGradient id={`${uid}-accent`} x1="18" y1="10" x2="49" y2="52" gradientUnits="userSpaceOnUse"><stop stopColor="var(--icon-accent-light, #dae3d1)" /><stop offset=".48" stopColor="var(--icon-accent-mid, #acbaa4)" /><stop offset="1" stopColor="var(--icon-accent-dark, #70856f)" /></linearGradient>
        {brand && <><linearGradient id={`${uid}-tile`} x1="8" y1="5" x2="55" y2="61" gradientUnits="userSpaceOnUse"><stop stopColor="#45453f" /><stop offset=".5" stopColor="#292b25" /><stop offset="1" stopColor="#181c16" /></linearGradient><linearGradient id={`${uid}-rim`} x1="12" y1="4" x2="48" y2="61" gradientUnits="userSpaceOnUse"><stop stopColor="#868779" /><stop offset=".35" stopColor="#3b3e34" /><stop offset="1" stopColor="#0e130d" /></linearGradient></>}
      </defs>
      {brand ? <><rect x="5" y="8" width="54" height="53" rx="15" fill="#10150f" /><rect x="5" y="3" width="54" height="54" rx="15" fill={fill('tile')} stroke={fill('rim')} strokeWidth="1.2" /><path d="M18 5H45Q55 5 57 15" stroke="#ffffed" strokeOpacity=".15" strokeLinecap="round" /></> : null}
      {!control && <ellipse className="icon-3d-ground" cx="34" cy={brand ? 49 : 59} rx={brand ? 18 : 18} ry={brand ? 3 : 2.5} fill="var(--icon-shadow-color)" opacity={brand ? '.28' : '.2'} />}
      <g transform={brand ? 'translate(10 9) scale(.69)' : undefined}><g className="icon-3d-body">{glyph}</g></g>
    </svg>
  })
  Icon.displayName = name
  return Icon
}

export const KBaseIcon = createIcon('KBaseIcon', true)
export const AssistantIcon = createIcon('AssistantIcon', true)
export const AdjustmentsHorizontalIcon = createIcon('AdjustmentsHorizontalIcon')
export const ArrowDownIcon = createIcon('ArrowDownIcon')
export const ArrowDownTrayIcon = createIcon('ArrowDownTrayIcon')
export const ArrowLeftIcon = createIcon('ArrowLeftIcon')
export const ArrowPathIcon = createIcon('ArrowPathIcon')
export const ArrowRightIcon = createIcon('ArrowRightIcon')
export const ArrowUpIcon = createIcon('ArrowUpIcon')
export const ArrowUpRightIcon = createIcon('ArrowUpRightIcon')
export const ArrowUpTrayIcon = createIcon('ArrowUpTrayIcon')
export const ArrowsPointingOutIcon = createIcon('ArrowsPointingOutIcon')
export const Bars3Icon = createIcon('Bars3Icon')
export const BeakerIcon = createIcon('BeakerIcon')
export const BoltIcon = createIcon('BoltIcon')
export const BookOpenIcon = createIcon('BookOpenIcon')
export const ChartBarIcon = createIcon('ChartBarIcon')
export const ChartBarSquareIcon = createIcon('ChartBarSquareIcon')
export const ChatBubbleLeftRightIcon = createIcon('ChatBubbleLeftRightIcon')
export const CheckCircleIcon = createIcon('CheckCircleIcon')
export const CheckIcon = createIcon('CheckIcon')
export const ChevronDownIcon = createIcon('ChevronDownIcon')
export const ChevronLeftIcon = createIcon('ChevronLeftIcon')
export const ChevronRightIcon = createIcon('ChevronRightIcon')
export const CircleStackIcon = createIcon('CircleStackIcon')
export const ClipboardDocumentIcon = createIcon('ClipboardDocumentIcon')
export const ClockIcon = createIcon('ClockIcon')
export const CloudArrowUpIcon = createIcon('CloudArrowUpIcon')
export const CodeBracketIcon = createIcon('CodeBracketIcon')
export const Cog6ToothIcon = createIcon('Cog6ToothIcon')
export const CommandLineIcon = createIcon('CommandLineIcon')
export const CpuChipIcon = createIcon('CpuChipIcon')
export const CubeTransparentIcon = createIcon('CubeTransparentIcon')
export const CursorArrowRaysIcon = createIcon('CursorArrowRaysIcon')
export const DocumentChartBarIcon = createIcon('DocumentChartBarIcon')
export const DocumentDuplicateIcon = createIcon('DocumentDuplicateIcon')
export const DocumentMagnifyingGlassIcon = createIcon('DocumentMagnifyingGlassIcon')
export const DocumentTextIcon = createIcon('DocumentTextIcon')
export const ExclamationCircleIcon = createIcon('ExclamationCircleIcon')
export const ExclamationTriangleIcon = createIcon('ExclamationTriangleIcon')
export const EyeIcon = createIcon('EyeIcon')
export const EyeSlashIcon = createIcon('EyeSlashIcon')
export const FlagIcon = createIcon('FlagIcon')
export const FunnelIcon = createIcon('FunnelIcon')
export const InformationCircleIcon = createIcon('InformationCircleIcon')
export const KeyIcon = createIcon('KeyIcon')
export const LightBulbIcon = createIcon('LightBulbIcon')
export const LockClosedIcon = createIcon('LockClosedIcon')
export const MagnifyingGlassIcon = createIcon('MagnifyingGlassIcon')
export const MinusIcon = createIcon('MinusIcon')
export const MoonIcon = createIcon('MoonIcon')
export const PauseIcon = createIcon('PauseIcon')
export const PlayIcon = createIcon('PlayIcon')
export const PlusIcon = createIcon('PlusIcon')
export const RectangleGroupIcon = createIcon('RectangleGroupIcon')
export const RocketLaunchIcon = createIcon('RocketLaunchIcon')
export const ServerStackIcon = createIcon('ServerStackIcon')
export const ShareIcon = createIcon('ShareIcon')
export const ShieldCheckIcon = createIcon('ShieldCheckIcon')
export const SparklesIcon = createIcon('SparklesIcon')
export const Square3Stack3DIcon = createIcon('Square3Stack3DIcon')
export const Squares2X2Icon = createIcon('Squares2X2Icon')
export const StopIcon = createIcon('StopIcon')
export const SunIcon = createIcon('SunIcon')
export const TrashIcon = createIcon('TrashIcon')
export const ViewColumnsIcon = createIcon('ViewColumnsIcon')
export const XMarkIcon = createIcon('XMarkIcon')
export const OpenAIIcon = createIcon('OpenAIIcon')
export const BailianIcon = createIcon('BailianIcon')
