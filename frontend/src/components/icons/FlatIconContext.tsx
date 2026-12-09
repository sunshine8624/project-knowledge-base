import { createContext, type ReactNode } from 'react'
import {
  AdjustmentsHorizontalIcon, ArrowDownIcon, ArrowDownTrayIcon, ArrowLeftIcon,
  ArrowPathIcon, ArrowRightIcon, ArrowUpIcon, ArrowUpRightIcon, ArrowUpTrayIcon,
  ArrowsPointingOutIcon, Bars3Icon, BeakerIcon, BoltIcon, BookOpenIcon,
  ChartBarIcon, ChartBarSquareIcon, ChatBubbleLeftRightIcon, CheckCircleIcon,
  CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleStackIcon,
  ClipboardDocumentIcon, ClockIcon, CloudArrowUpIcon, CodeBracketIcon, Cog6ToothIcon,
  CommandLineIcon, CpuChipIcon, CubeTransparentIcon, CursorArrowRaysIcon,
  DocumentChartBarIcon, DocumentDuplicateIcon, DocumentMagnifyingGlassIcon,
  DocumentTextIcon, ExclamationCircleIcon, ExclamationTriangleIcon, EyeIcon,
  EyeSlashIcon, FlagIcon, FunnelIcon, InformationCircleIcon, KeyIcon,
  LightBulbIcon, LockClosedIcon, MagnifyingGlassIcon, MinusIcon, MoonIcon,
  PauseIcon, PlayIcon, PlusIcon, RectangleGroupIcon, RocketLaunchIcon,
  ServerStackIcon, ShareIcon, ShieldCheckIcon, SparklesIcon, Square3Stack3DIcon,
  Squares2X2Icon, StopIcon, SunIcon, TrashIcon, ViewColumnsIcon, XMarkIcon,
} from '@heroicons/react/24/outline'
import { SparklesIcon as SolidSparklesIcon } from '@heroicons/react/24/solid'
import { FlatOpenAIIcon, FlatBailianIcon } from './FlatBrandIcons'

// Ordinary interface icons are flat everywhere, including newly added pages.
export const FlatIconContext = createContext(true)

/** A nested interface control can opt out of an illustrated scene. */
export function FlatIconProvider({ children }: { children: ReactNode }) {
  return <FlatIconContext.Provider value={true}>{children}</FlatIconContext.Provider>
}

/** Keep physical objects only inside animated process illustrations. */
export function SculptedIconProvider({ children }: { children: ReactNode }) {
  return <FlatIconContext.Provider value={false}>{children}</FlatIconContext.Provider>
}

export const flatIcons = {
  AdjustmentsHorizontalIcon, ArrowDownIcon, ArrowDownTrayIcon, ArrowLeftIcon,
  ArrowPathIcon, ArrowRightIcon, ArrowUpIcon, ArrowUpRightIcon, ArrowUpTrayIcon,
  ArrowsPointingOutIcon, Bars3Icon, BeakerIcon, BoltIcon, BookOpenIcon,
  ChartBarIcon, ChartBarSquareIcon, ChatBubbleLeftRightIcon, CheckCircleIcon,
  CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CircleStackIcon,
  ClipboardDocumentIcon, ClockIcon, CloudArrowUpIcon, CodeBracketIcon, Cog6ToothIcon,
  CommandLineIcon, CpuChipIcon, CubeTransparentIcon, CursorArrowRaysIcon,
  DocumentChartBarIcon, DocumentDuplicateIcon, DocumentMagnifyingGlassIcon,
  DocumentTextIcon, ExclamationCircleIcon, ExclamationTriangleIcon, EyeIcon,
  EyeSlashIcon, FlagIcon, FunnelIcon, InformationCircleIcon, KeyIcon,
  LightBulbIcon, LockClosedIcon, MagnifyingGlassIcon, MinusIcon, MoonIcon,
  PauseIcon, PlayIcon, PlusIcon, RectangleGroupIcon, RocketLaunchIcon,
  ServerStackIcon, ShareIcon, ShieldCheckIcon, SparklesIcon, Square3Stack3DIcon,
  Squares2X2Icon, StopIcon, SunIcon, TrashIcon, ViewColumnsIcon, XMarkIcon,
  KBaseIcon: Square3Stack3DIcon,
  AssistantIcon: SolidSparklesIcon,
  OpenAIIcon: FlatOpenAIIcon,
  BailianIcon: FlatBailianIcon,
}
