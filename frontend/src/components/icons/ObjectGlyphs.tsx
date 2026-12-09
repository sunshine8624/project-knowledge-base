import type { ReactNode } from 'react'
import type { IconMaterials } from './ControlGlyphs'

// Each object is built from separate top, edge and side surfaces. Geometry is
// shared only where the objects really share a physical form (paper, cylinders).
function Solid({ d, m, depth = 4.5 }: { d: string; m: IconMaterials; depth?: number }) {
  return <><path d={d} fill={m.side} transform={`translate(2 ${depth})`} stroke={m.inset} strokeWidth=".8" strokeLinejoin="round" /><path d={d} fill={m.side} transform={`translate(1 ${depth / 2})`} /><path d={d} fill={m.front} stroke={m.edge} strokeWidth=".8" strokeLinejoin="round" /></>
}

function Sheet({ m, children }: { m: IconMaterials; children?: ReactNode }) {
  return <><Solid m={m} d="M17 9 39 7 49 16 49 49 19 53Q15 53 15 49V13Q15 10 17 9Z" /><path d="M39 7V19L49 16Z" fill={m.accent} stroke={m.edge} strokeWidth=".6" /><path d="M21 23 36 21M21 29 40 27M21 35 36 33" fill="none" stroke={m.inset} strokeWidth="2.4" strokeLinecap="round" opacity=".7" />{children}</>
}

function Stack({ m, count = 3 }: { m: IconMaterials; count?: number }) {
  return <>{Array.from({ length: count }, (_, i) => {
    const y = (count - i - 1) * 11
    return <g key={i}><path d={`M9 ${19 + y} 31 ${8 + y} 55 ${19 + y}V${24 + y}L32 ${36 + y} 9 ${25 + y}Z`} fill={m.side} stroke={m.inset} strokeWidth=".6" /><path d={`M9 ${19 + y} 31 ${8 + y} 55 ${19 + y} 32 ${31 + y}Z`} fill={i === count - 1 ? m.front : m.accent} stroke={m.edge} strokeWidth=".7" /><path d={`M32 ${31 + y}V${36 + y}L9 ${25 + y}V${19 + y}Z`} fill={m.accent} opacity=".45" /></g>
  })}</>
}

function Database({ m, server = false }: { m: IconMaterials; server?: boolean }) {
  return <>{[37, 24, 11].map((y, i) => <g className="icon-layer-cylinder" key={y}><path d={`M11 ${y + 6}V${y + 15}C11 ${y + 26} 53 ${y + 26} 53 ${y + 15}V${y + 6}Z`} fill={m.side} stroke={m.inset} strokeWidth=".6" /><ellipse cx="32" cy={y + 6} rx="21" ry="8" fill={i === 2 ? m.front : m.accent} stroke={m.edge} strokeWidth=".8" /><path d={`M15 ${y + 14}Q23 ${y + 18} 32 ${y + 18}`} fill="none" stroke={m.shine} strokeWidth="1" opacity=".35" />{server && <><circle cx="45" cy={y + 15} r="1.4" fill={m.accent} /><circle cx="40" cy={y + 16} r="1.4" fill={m.shine} /></>}</g>)}</>
}

function Lens({ m, small = false }: { m: IconMaterials; small?: boolean }) {
  return <g transform={small ? 'translate(17 21) scale(.72)' : undefined}><Solid m={m} d="M39 37 56 51Q59 55 55 58 53 59 50 56L35 41Z" /><ellipse cx="26" cy="25" rx="19" ry="20" fill={m.side} transform="translate(1.5 4)" /><ellipse cx="26" cy="25" rx="19" ry="20" fill={m.front} stroke={m.edge} strokeWidth=".9" /><ellipse cx="26" cy="25" rx="12.2" ry="13.2" fill={m.accent} stroke={m.inset} strokeWidth="1.2" /><path d="M18 24Q18 16 25 15" fill="none" stroke={m.shine} strokeWidth="2.5" strokeLinecap="round" opacity=".85" /></g>
}

function Spark({ m }: { m: IconMaterials }) {
  return <><Solid m={m} d="M30 7C33 21 38 26 52 29 38 32 33 37 30 52 27 37 22 32 8 29 22 26 27 21 30 7Z" /><path d="M30 7V29L8 29C22 26 27 21 30 7Z" fill={m.shine} opacity=".4" /><path d="M30 29 52 29C38 32 33 37 30 52Z" fill={m.accent} opacity=".65" /><circle className="icon-3d-glint" cx="51" cy="12" r="4.5" fill={m.accent} stroke={m.edge} strokeWidth=".7" /><circle cx="49.8" cy="10.7" r="1.2" fill={m.shine} /></>
}

function Badge({ m, kind }: { m: IconMaterials; kind: 'check' | 'info' | 'warning' | 'clock' }) {
  return <><ellipse cx="32" cy="34" rx="23" ry="24" fill={m.side} /><ellipse cx="30" cy="29" rx="23" ry="24" fill={m.front} stroke={m.edge} strokeWidth="1" /><ellipse cx="30" cy="29" rx="18" ry="19" fill={m.accent} opacity=".75" stroke={m.inset} strokeWidth=".6" />{kind === 'check' ? <path d="M19 28 27 36 42 20" fill="none" stroke={m.shine} strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" /> : kind === 'clock' ? <><path d="M30 16V29L40 34" fill="none" stroke={m.inset} strokeWidth="3" strokeLinecap="round" /><circle cx="30" cy="29" r="3" fill={m.shine} /></> : <><rect x="27" y={kind === 'info' ? 26 : 17} width="6" height="15" rx="2.5" fill={m.inset} /><circle cx="30" cy={kind === 'info' ? 19 : 40} r="3" fill={m.inset} /></>}<path d="M14 22Q17 12 27 11" fill="none" stroke={m.shine} strokeWidth="1.5" strokeLinecap="round" opacity=".7" /></>
}

function Chart({ m, paper = false }: { m: IconMaterials; paper?: boolean }) {
  return <>{paper ? <Sheet m={m} /> : <><path d="M6 49 31 36 59 48 34 61Z" fill={m.side} /><path d="M6 46 31 33 59 45 34 58Z" fill={m.front} stroke={m.edge} strokeWidth=".7" /></>}{[[13, 32, 13], [27, 21, 23], [41, 10, 33]].map(([x, y, h], i) => <g key={x} transform={paper ? 'translate(3 9) scale(.8)' : undefined}><path d={`M${x} ${y}l7 -3 6 3 -7 4Z`} fill={m.front} stroke={m.edge} strokeWidth=".8" /><path d={`M${x} ${y}l6 4v${h}l-6 -4Z`} fill={i === 1 ? m.accent : m.front} /><path d={`M${x + 6} ${y + 4}l7 -4v${h}l-7 4Z`} fill={m.side} /></g>)}</>
}

function Shield({ m, lock = false }: { m: IconMaterials; lock?: boolean }) {
  return <><Solid m={m} d="M31 6 53 14V31C53 44 44 51 32 57 19 52 10 45 10 32V15Z" depth={3} /><path d="M31 11 47 17V31C47 41 40 47 32 51 22 47 16 41 16 32V18Z" fill={m.accent} stroke={m.edge} strokeWidth=".7" /><path d="M31 11V51C22 47 16 41 16 32V18Z" fill={m.shine} opacity=".13" />{lock ? <><path d="M26 27V22a6 6 0 0 1 12 0v5" stroke={m.inset} strokeWidth="3" fill="none" /><rect x="23" y="27" width="18" height="16" rx="3" fill={m.side} /><circle cx="32" cy="33" r="2" fill={m.shine} /></> : <path d="M23 30 29 36 41 23" fill="none" stroke={m.shine} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />}</>
}

function Book({ m }: { m: IconMaterials }) {
  return <><path d="M6 17 30 20 58 13V49L32 57 6 51Z" fill={m.side} /><path d="M8 12Q20 10 31 17 43 8 56 9V43Q42 43 32 51 21 45 8 46Z" fill={m.front} stroke={m.edge} strokeWidth=".8" /><path d="M32 18V51Q22 45 8 46V12Q21 11 32 18Z" fill={m.accent} opacity=".28" /><path d="M32 18V50" stroke={m.inset} strokeWidth="2" /><path d="M13 20Q20 19 26 23M13 27Q20 26 26 30M13 34Q20 33 26 37M38 21 50 17M38 28 50 24M38 35 47 32" stroke={m.inset} strokeWidth="1.6" strokeLinecap="round" opacity=".65" /><path d="M37 14 42 12V28L39.5 26 37 29Z" fill={m.accent} /></>
}

function Panel({ m, kind }: { m: IconMaterials; kind: 'terminal' | 'layout' | 'columns' | 'code' }) {
  return <><Solid m={m} d="M9 11 50 7Q54 7 54 12V47L12 54Q7 55 7 49V16Q7 12 9 11Z" /><path d="M12 20 49 16V42L12 48Z" fill={m.inset} stroke={m.side} strokeWidth="1" /><circle cx="14" cy="16" r="1.4" fill={m.accent} /><circle cx="20" cy="15.5" r="1.4" fill={m.side} />{kind === 'terminal' || kind === 'code' ? <><path d="M18 27 23 31 18 36M29 37 39 35" fill="none" stroke={m.accent} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />{kind === 'code' && <path d="M40 25 35 30 40 34" fill="none" stroke={m.shine} strokeWidth="2.6" strokeLinecap="round" />}</> : <><path d="M16 25 25 24V42L16 44Z" fill={m.accent} /><path d={kind === 'columns' ? 'M29 23 44 21V39L29 42Z' : 'M29 23 44 21V28L29 30ZM29 34 44 32V39L29 41Z'} fill={m.front} /></>}</>
}

function Gear({ m }: { m: IconMaterials }) {
  const d = 'M27 6H36L38 13 43 16 50 14 55 22 50 28V34L55 40 50 48 42 46 37 49 35 57H26L24 50 19 47 12 49 7 41 12 35V29L7 23 12 15 20 17 25 14Z'
  return <><Solid m={m} d={d} depth={3} /><circle cx="31" cy="31" r="14" fill={m.side} stroke={m.edge} strokeWidth="1.2" /><circle cx="31" cy="29" r="9" fill={m.accent} stroke={m.inset} strokeWidth="1.2" /><path d="M25 27a6 6 0 0 1 7-4" fill="none" stroke={m.shine} strokeWidth="1.7" strokeLinecap="round" /><path d="M15 20 20 22M28 10 29 15M47 20 43 22" stroke={m.shine} strokeWidth="1.3" strokeLinecap="round" opacity=".7" /></>
}

export function getObjectGlyph(name: string, m: IconMaterials): ReactNode {
  switch (name) {
    case 'OpenAIIcon': return <><g transform="translate(1 3)">{Array.from({ length: 6 }, (_, i) => <rect key={i} x="25" y="5" width="20" height="32" rx="10" transform={`rotate(${i * 60} 32 31)`} fill="none" stroke={m.side} strokeWidth="6" />)}</g>{Array.from({ length: 6 }, (_, i) => <g key={i} transform={`rotate(${i * 60} 32 31)`}><rect x="25" y="5" width="20" height="32" rx="10" fill="none" stroke={m.front} strokeWidth="4.5" /><path d="M29 10Q35 6 40 11" fill="none" stroke={m.shine} strokeWidth="1" strokeLinecap="round" /></g>)}<path d="M26 28 32 24 38 28V35L32 39 26 35Z" fill={m.accent} stroke={m.edge} strokeWidth=".8" /></>
    case 'BailianIcon': return <>{Array.from({ length: 4 }, (_, i) => <g key={i} transform={`rotate(${i * 90} 32 31)`}><Solid m={m} d="M32 7C48-1 61 14 48 26L35 36 27 27Z" /><path d="M32 10C42 5 48 9 49 15L35 30 30 26Z" fill={m.accent} /></g>)}<circle cx="32" cy="31" r="6.5" fill={m.front} stroke={m.edge} strokeWidth="1" /></>
    case 'KBaseIcon':
    case 'Square3Stack3DIcon':
      return <><Stack m={m} /><circle cx="32" cy="20" r="5" fill={m.accent} stroke={m.edge} strokeWidth=".9" /><circle cx="30.5" cy="18.3" r="1.4" fill={m.shine} /></>
    case 'AssistantIcon':
    case 'SparklesIcon': return <Spark m={m} />
    case 'DocumentTextIcon': return <Sheet m={m} />
    case 'DocumentDuplicateIcon': return <><g transform="translate(-7 6) scale(.9)"><Sheet m={m} /></g><g transform="translate(7 -2) scale(.9)"><Sheet m={m} /></g></>
    case 'ClipboardDocumentIcon': return <><Sheet m={m} /><Solid m={m} d="M23 8 37 6 40 9V16L23 18Z" depth={2} /><path d="M27 11 35 10" stroke={m.inset} strokeWidth="2" strokeLinecap="round" /></>
    case 'DocumentMagnifyingGlassIcon': return <><g transform="translate(-4) scale(.92)"><Sheet m={m} /></g><Lens m={m} small /></>
    case 'CircleStackIcon': return <Database m={m} />
    case 'ServerStackIcon': return <Database m={m} server />
    case 'ChartBarIcon':
    case 'ChartBarSquareIcon': return <Chart m={m} />
    case 'DocumentChartBarIcon': return <Chart m={m} paper />
    case 'BookOpenIcon': return <Book m={m} />
    case 'MagnifyingGlassIcon': return <Lens m={m} />
    case 'Cog6ToothIcon': return <Gear m={m} />
    case 'ShieldCheckIcon': return <Shield m={m} />
    case 'LockClosedIcon': return <><path d="M19 28V19a13 13 0 0 1 26 0V28" fill="none" stroke={m.side} strokeWidth="7" /><path d="M17 27V17a13 13 0 0 1 26 0V27" fill="none" stroke={m.front} strokeWidth="6" /><Solid m={m} d="M12 27 46 23Q51 23 51 29V49L16 55Q12 55 12 50Z" /><circle cx="32" cy="36" r="4" fill={m.inset} /><path d="M32 37V44" stroke={m.inset} strokeWidth="3" strokeLinecap="round" /></>
    case 'CheckCircleIcon': return <Badge m={m} kind="check" />
    case 'InformationCircleIcon': return <Badge m={m} kind="info" />
    case 'ExclamationCircleIcon': return <Badge m={m} kind="warning" />
    case 'ClockIcon': return <Badge m={m} kind="clock" />
    case 'ExclamationTriangleIcon': return <><Solid m={m} d="M28 9Q31 3 35 9L58 47Q61 53 54 53H9Q3 53 7 47Z" /><path d="M31 14 49 46H13Z" fill={m.accent} /><rect x="28" y="23" width="6" height="13" rx="2.4" fill={m.inset} /><circle cx="31" cy="41" r="3" fill={m.inset} /></>
    case 'CpuChipIcon': return <>{[17, 28, 39].map(n => <g key={n}><path d={`M${n} 13v-7M${n + 6} 48v8M13 ${n + 3}H5M49 ${n - 2}h8`} stroke={m.side} strokeWidth="4" strokeLinecap="round" /></g>)}<Solid m={m} d="M14 17 39 8 53 17 53 43 28 54 14 45Z" /><path d="M14 17 28 25 53 17 39 8Z" fill={m.accent} /><path d="M28 25V54L53 43V17Z" fill={m.side} /><path d="M20 28 29 33 45 27V38L29 45 20 40Z" fill={m.front} stroke={m.edge} strokeWidth=".8" /><path className="icon-3d-glint" d="M25 32 30 35 39 31" fill="none" stroke={m.shine} strokeWidth="1.5" /></>
    case 'CubeTransparentIcon': return <><path d="M8 19 31 6 56 19V46L32 59 8 46Z" fill={m.side} stroke={m.inset} strokeWidth=".8" /><path d="M8 19 31 6 56 19 32 33Z" fill={m.front} stroke={m.edge} strokeWidth="1" /><path d="M8 19 32 33V59L8 46Z" fill={m.accent} stroke={m.edge} strokeWidth=".7" /><path d="M32 33 56 19V46L32 59Z" fill={m.side} /><path d="M19 25 42 13M19 40 32 47 46 39M32 33V59" stroke={m.shine} strokeWidth="1" opacity=".6" /></>
    case 'Squares2X2Icon': return <>{[[7, 12], [34, 7], [7, 37], [34, 32]].map(([x, y], i) => <g key={i}><Solid m={{ ...m, front: i === 1 ? m.accent : m.front }} d={`M${x} ${y}l18 -3 3 3v16l-18 3 -3 -3Z`} depth={3} /><path d={`M${x + 2} ${y + 2}l15 -2`} stroke={m.shine} strokeWidth="1" opacity=".8" /></g>)}</>
    case 'RectangleGroupIcon': return <Panel m={m} kind="layout" />
    case 'ViewColumnsIcon': return <Panel m={m} kind="columns" />
    case 'CommandLineIcon': return <Panel m={m} kind="terminal" />
    case 'CodeBracketIcon': return <Panel m={m} kind="code" />
    case 'ChatBubbleLeftRightIcon': return <><g transform="translate(15 19) scale(.85)"><Solid m={{ ...m, front: m.accent }} d="M10 10H44Q49 10 49 16V36Q49 41 43 41H24L13 49V41H10Q5 41 5 35V16Q5 10 10 10Z" /></g><Solid m={m} d="M8 7 42 4Q48 4 48 10V31Q48 36 42 37L24 39 12 49V40H8Q3 40 3 34V13Q3 7 8 7Z" /><path d="M13 17 37 15M13 25 30 23" stroke={m.inset} strokeWidth="3" strokeLinecap="round" opacity=".7" /></>
    case 'FunnelIcon': return <><path d="M9 14V20L26 38V52L38 57V37L55 19V14Z" fill={m.side} stroke={m.inset} strokeWidth=".6" /><path d="M9 14 27 33 38 34 55 14Z" fill={m.front} stroke={m.edge} strokeWidth="1" /><ellipse cx="32" cy="14" rx="23" ry="8" fill={m.front} stroke={m.edge} strokeWidth=".8" /><ellipse cx="32" cy="13" rx="17" ry="4" fill={m.accent} stroke={m.side} strokeWidth="1" /><path d="M27 33V51L32 53V34" fill={m.accent} /></>
    case 'BoltIcon': return <><Solid m={m} d="M34 4 10 33H28L23 57 53 24H35L42 4Z" depth={3} /><path d="M34 4 10 33H28L33 27 22 29Z" fill={m.shine} opacity=".4" /><path d="M23 57 53 24H35L42 4 32 30H43Z" fill={m.accent} opacity=".55" /></>
    case 'AdjustmentsHorizontalIcon': return <>{[[15, 22], [30, 42], [45, 19]].map(([y, x]) => <g key={y}><path d={`M8 ${y + 2} 54 ${y - 2}`} stroke={m.side} strokeWidth="6" strokeLinecap="round" /><path d={`M8 ${y - 1} 54 ${y - 5}`} stroke={m.front} strokeWidth="3" strokeLinecap="round" /><ellipse cx={x + 1} cy={y + 1} rx="6.5" ry="8" fill={m.side} /><ellipse cx={x} cy={y - 3} rx="6.5" ry="8" fill={m.front} stroke={m.edge} strokeWidth=".8" /><path d={`M${x - 2} ${y - 7}v5`} stroke={m.shine} strokeWidth="1.5" strokeLinecap="round" /></g>)}</>
    case 'ShareIcon': return <><path d="M17 33 44 15M17 33 45 48" fill="none" stroke={m.side} strokeWidth="7" strokeLinecap="round" /><path d="M17 29 44 11M17 29 45 44" fill="none" stroke={m.accent} strokeWidth="4" strokeLinecap="round" />{[[15, 30], [45, 12], [46, 46]].map(([x, y]) => <g key={y}><ellipse cx={x + 1} cy={y + 3} rx="9" ry="10" fill={m.side} /><ellipse cx={x} cy={y} rx="9" ry="10" fill={m.front} stroke={m.edge} strokeWidth=".9" /><ellipse cx={x - 2} cy={y - 3} rx="3" ry="3.5" fill={m.shine} opacity=".7" /></g>)}</>
    case 'CloudArrowUpIcon': return <><Solid m={m} d="M15 42C2 42 2 22 15 21 15 5 39 1 45 19 61 17 64 40 49 43Z" /><path d="M32 24 20 36H28V51H37V36H45Z" fill={m.side} transform="translate(0 3)" /><path d="M32 24 20 36H28V51H37V36H45Z" fill={m.accent} stroke={m.edge} strokeWidth=".8" /></>
    case 'LightBulbIcon': return <><path d="M24 44H40V54L32 59 24 55Z" fill={m.side} /><path d="M24 46 40 44M24 51 40 49" stroke={m.front} strokeWidth="2.5" /><Solid m={m} d="M24 42C24 33 13 32 13 20 13-2 51-2 51 20 51 32 40 33 40 42Z" /><path d="M28 39 25 26M36 39 39 26M24 25 32 29 40 24" fill="none" stroke={m.accent} strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round" /><path d="M20 21Q18 12 28 9" fill="none" stroke={m.shine} strokeWidth="2.5" strokeLinecap="round" /></>
    case 'KeyIcon': return <><Solid m={m} d="M31 8C20-1 5 7 5 21 5 32 16 38 26 32L36 42V50H44V57H54L59 51 34 26C37 20 36 13 31 8Z" /><circle cx="19" cy="17" r="6.5" fill={m.inset} stroke={m.accent} strokeWidth="2" /><path d="M31 30 51 50" stroke={m.shine} strokeWidth="2" strokeLinecap="round" opacity=".65" /></>
    case 'TrashIcon': return <><Solid m={m} d="M14 21 48 17 45 50Q45 55 39 56L22 58Q17 58 17 52Z" /><path d="M26 28 27 48M38 26 36 47" stroke={m.inset} strokeWidth="2.7" strokeLinecap="round" opacity=".7" /><Solid m={m} d="M10 14 29 9 52 12V19L31 23 10 21Z" depth={2} /><path d="M25 12V7Q31 2 38 6V10" fill="none" stroke={m.side} strokeWidth="4" strokeLinecap="round" /><path d="M13 15 31 12 48 14" stroke={m.shine} strokeWidth="1.2" fill="none" /></>
    case 'EyeIcon':
    case 'EyeSlashIcon': return <><Solid m={m} d="M3 28Q31-5 60 28 32 61 3 28Z" depth={3} /><ellipse cx="31" cy="28" rx="12" ry="14" fill={m.accent} stroke={m.side} strokeWidth="1" /><ellipse cx="31" cy="28" rx="6" ry="8" fill={m.inset} /><circle cx="28" cy="24" r="3" fill={m.shine} />{name === 'EyeSlashIcon' && <><path d="M9 9 56 53" stroke={m.side} strokeWidth="7" strokeLinecap="round" /><path d="M8 6 55 50" stroke={m.front} strokeWidth="4" strokeLinecap="round" /></>}</>
    case 'SunIcon': return <>{Array.from({ length: 8 }, (_, i) => <path key={i} d="M32 4V10" transform={`rotate(${i * 45} 32 30)`} stroke={m.side} strokeWidth="4" strokeLinecap="round" />)}<circle cx="33" cy="34" r="16" fill={m.side} /><circle cx="31" cy="29" r="16" fill={m.front} stroke={m.edge} strokeWidth="1" /><path d="M21 26Q22 19 29 18" stroke={m.shine} strokeWidth="2" fill="none" strokeLinecap="round" /></>
    case 'MoonIcon': return <><Solid m={m} d="M41 5C15 1-3 31 17 50 32 64 54 56 60 37 40 45 23 24 41 5Z" /><path d="M21 13C7 29 16 49 32 50" fill="none" stroke={m.shine} strokeWidth="1.8" strokeLinecap="round" opacity=".75" /><path d="M48 9 50 15 56 17 50 19 48 25 46 19 40 17 46 15Z" fill={m.accent} /></>
    case 'BeakerIcon': return <><Solid m={m} d="M23 6H42V12H39V27L55 49Q59 56 50 56H14Q6 56 10 49L26 27V12H23Z" /><path d="M20 39 32 31 46 39 53 50Q55 52 50 52H15Q11 52 13 49Z" fill={m.accent} stroke={m.edge} strokeWidth=".7" /><circle cx="29" cy="43" r="3" fill={m.shine} opacity=".8" /><circle cx="38" cy="47" r="2" fill={m.shine} opacity=".6" /><path d="M30 15V27L19 43" stroke={m.shine} strokeWidth="1.6" strokeLinecap="round" fill="none" /></>
    case 'FlagIcon': return <><path d="M14 7V57" stroke={m.side} strokeWidth="5" strokeLinecap="round" /><path d="M12 6V54" stroke={m.front} strokeWidth="3" strokeLinecap="round" /><Solid m={m} d="M14 10Q26 3 38 9 49 14 56 9V36Q45 42 35 36 24 30 14 37Z" depth={3} /><path d="M35 9V36Q26 31 24 32V8Q29 7 35 9Z" fill={m.accent} /></>
    case 'RocketLaunchIcon': return <><path d="M20 33 9 36 5 51 22 46M31 45 31 58 45 52 44 35" fill={m.side} stroke={m.edge} strokeWidth=".7" /><Solid m={m} d="M18 34C26 14 41 5 57 6 58 26 46 44 31 48Z" /><path d="M41 10Q50 5 57 6 58 15 54 24Z" fill={m.accent} /><circle cx="38" cy="26" r="7" fill={m.side} stroke={m.edge} strokeWidth="1.5" /><circle cx="37" cy="24" r="4" fill={m.accent} /><path d="M16 43 8 57 22 51Z" fill={m.accent} /><path d="M17 47 13 53 20 50Z" fill={m.shine} /></>
    default: return null
  }
}
