import type { ReactNode } from 'react'

/** Shared fills are supplied by the icon factory, normally as url(#material-id). */
export interface IconMaterials {
  front: string
  side: string
  edge: string
  accent: string
  inset: string
  shine: string
}

type Point = readonly [number, number]
const depth: Point = [1.8, 3.8]
const points = (vertices: readonly Point[]) => vertices.map(vertex => vertex.join(',')).join(' ')

/** A solid polygon: rear face, individual thickness facets, then the top face. */
function Solid({ vertices, m, accent = false }: { vertices: readonly Point[]; m: IconMaterials; accent?: boolean }) {
  return <g>
    <polygon points={points(vertices.map(([x, y]) => [x + depth[0], y + depth[1]]))} fill={m.side} />
    {vertices.map(([x, y], index) => {
      const [nextX, nextY] = vertices[(index + 1) % vertices.length]
      return <polygon key={index} points={points([[x, y], [nextX, nextY], [nextX + depth[0], nextY + depth[1]], [x + depth[0], y + depth[1]]])} fill={nextX - x > 0 ? m.edge : m.side} />
    })}
    <polygon points={points(vertices)} fill={accent ? m.accent : m.front} />
  </g>
}

/** Curved solids retain a separate lower wall, rather than a blurred shadow. */
function CurvedSolid({ d, highlight, m, accent = false }: { d: string; highlight?: string; m: IconMaterials; accent?: boolean }) {
  return <g>
    <path d={d} transform="translate(1.5 3)" fill={m.side} />
    <path d={d} transform="translate(.7 1.3)" fill={m.edge} />
    <path d={d} fill={accent ? m.accent : m.front} />
    {highlight && <path d={highlight} fill={m.shine} opacity=".64" />}
  </g>
}

function Bar({ x, y, width, height, m, accent = false }: { x: number; y: number; width: number; height: number; m: IconMaterials; accent?: boolean }) {
  const right = x + width
  const bottom = y + height
  const radius = Math.min(2.8, height / 3, width / 3)
  const d = `M ${x + radius} ${y} H ${right - radius} Q ${right} ${y} ${right} ${y + radius} V ${bottom - radius} Q ${right} ${bottom} ${right - radius} ${bottom} H ${x + radius} Q ${x} ${bottom} ${x} ${bottom - radius} V ${y + radius} Q ${x} ${y} ${x + radius} ${y} Z`
  const highlight = `M ${x + radius} ${y + .8} H ${right - radius} Q ${right - .6} ${y + .8} ${right - .6} ${y + 2.1} H ${x + 1.1} Q ${x + 1.1} ${y + .8} ${x + radius} ${y + .8} Z`
  return <CurvedSolid d={d} highlight={highlight} m={m} accent={accent} />
}

function DirectionArrow({ direction, m }: { direction: 'up' | 'down' | 'left' | 'right' | 'diagonal'; m: IconMaterials }) {
  // Rotating the face before extrusion keeps the light and thickness consistent.
  const front: Point[] = [[13, 25], [34, 25], [34, 13], [53, 31], [34, 49], [34, 37], [13, 37]]
  const angle = { right: 0, down: 90, left: 180, up: -90, diagonal: -45 }[direction] * Math.PI / 180
  const vertices: Point[] = front.map(([x, y]) => [32 + (x - 32) * Math.cos(angle) - (y - 31) * Math.sin(angle), 31 + (x - 32) * Math.sin(angle) + (y - 31) * Math.cos(angle)])
  return <g className="icon-glyph-arrow"><Solid vertices={vertices} m={m} /><polygon points={points([vertices[0], vertices[1], [vertices[1][0] + 1, vertices[1][1] + 1.7], [vertices[0][0] + 1, vertices[0][1] + 1.7]])} fill={m.shine} opacity=".65" /></g>
}

function TransferArrow({ up, tray, m }: { up: boolean; tray: boolean; m: IconMaterials }) {
  const arrow: Point[] = up
    ? [[25, 39], [25, 23], [16, 23], [31, 8], [46, 23], [37, 23], [37, 39]]
    : [[25, 10], [37, 10], [37, 29], [46, 29], [31, 44], [16, 29], [25, 29]]
  return <g>
    {tray && <CurvedSolid m={m} d="M 11 36 H 18 V 46 H 44 V 36 H 51 V 49 Q 51 53 47 53 H 15 Q 11 53 11 49 Z" highlight="M 12 37 H 17 V 39 H 12 Z M 45 37 H 50 V 39 H 45 Z M 18 46 H 44 V 47.5 H 18 Z" />}
    <g className={up ? 'icon-glyph-lift' : 'icon-glyph-drop'}><Solid vertices={arrow} m={m} accent={tray} />
      <path d={up ? 'M 18 22 L 31 9 L 44 22 L 31 12 Z' : 'M 26 11 H 36 V 13 H 26 Z'} fill={m.shine} opacity=".6" />
    </g>
  </g>
}

function Chevron({ direction, m }: { direction: 'left' | 'right' | 'down'; m: IconMaterials }) {
  const front: Point[] = [[21, 12], [30, 12], [47, 30], [30, 48], [21, 48], [37, 30]]
  const angle = direction === 'left' ? Math.PI : direction === 'down' ? Math.PI / 2 : 0
  const vertices: Point[] = front.map(([x, y]) => [32 + (x - 34) * Math.cos(angle) - (y - 30) * Math.sin(angle), 30 + (x - 34) * Math.sin(angle) + (y - 30) * Math.cos(angle)])
  return <Solid vertices={vertices} m={m} />
}

function RoundedTile({ m }: { m: IconMaterials }) {
  return <CurvedSolid m={m} d="M 16 10 H 46 Q 52 10 52 16 V 45 Q 52 51 46 51 H 16 Q 10 51 10 45 V 16 Q 10 10 16 10 Z" highlight="M 17 11 H 45 Q 49 11 50.5 15 H 12 Q 13 11 17 11 Z" />
}

export function getControlGlyph(name: string, m: IconMaterials): ReactNode | null {
  switch (name) {
    case 'ArrowDownIcon': return <DirectionArrow direction="down" m={m} />
    case 'ArrowLeftIcon': return <DirectionArrow direction="left" m={m} />
    case 'ArrowRightIcon': return <DirectionArrow direction="right" m={m} />
    case 'ArrowUpIcon': return <DirectionArrow direction="up" m={m} />
    case 'ArrowUpRightIcon': return <DirectionArrow direction="diagonal" m={m} />
    case 'ArrowDownTrayIcon': return <TransferArrow up={false} tray m={m} />
    case 'ArrowUpTrayIcon': return <TransferArrow up tray m={m} />
    case 'ArrowPathIcon': return <g className="icon-glyph-rotor">
      <CurvedSolid m={m} d="M 17 27 C 18 17 27 12 36 15 C 40 16 43 18 45 22 L 38 22 L 49 34 L 57 20 L 51 21 C 47 12 40 7 31 7 C 19 7 10 15 9 27 Z" highlight="M 11 25 C 13 15 21 9 31 9 C 39 9 45 13 49 20 L 47 20 C 42 11 31 9 22 13 C 16 15 13 19 11 25 Z" />
      <CurvedSolid m={m} accent d="M 45 35 C 43 44 35 49 26 46 C 22 45 19 43 17 39 L 24 39 L 13 27 L 5 41 L 11 40 C 15 49 22 54 31 54 C 43 54 52 46 53 35 Z" highlight="M 46 36 H 51 C 50 42 47 47 42 50 C 47 45 48 41 48 37 Z" />
    </g>
    case 'ArrowsPointingOutIcon': return <g>
      <Solid m={m} vertices={[[10, 10], [27, 10], [22, 15], [30, 23], [23, 30], [15, 22], [10, 27]]} />
      <Solid m={m} vertices={[[52, 10], [52, 27], [47, 22], [39, 30], [32, 23], [40, 15], [35, 10]]} />
      <Solid m={m} vertices={[[10, 51], [10, 34], [15, 39], [23, 31], [30, 38], [22, 46], [27, 51]]} />
      <Solid m={m} vertices={[[52, 51], [35, 51], [40, 46], [32, 38], [39, 31], [47, 39], [52, 34]]} />
      <path d="M 11 11 H 25 L 23 13 H 13 V 24 L 11 26 Z M 37 11 H 51 V 25 L 49 23 V 13 H 39 Z" fill={m.shine} opacity=".65" />
    </g>
    case 'Bars3Icon': return <g className="icon-glyph-bars"><Bar x={10} y={12} width={42} height={8} m={m} /><Bar x={10} y={27} width={42} height={8} m={m} /><Bar x={10} y={42} width={42} height={8} m={m} /></g>
    case 'CheckIcon': return <g className="icon-glyph-check"><Solid m={m} accent vertices={[[9, 29], [16, 22], [26, 32], [46, 12], [54, 20], [26, 48]]} /><path d="M 11 29 L 16 24 L 26 34 L 46 14 L 51 19 L 46 16 L 26 37 Z" fill={m.shine} opacity=".6" /></g>
    case 'ChevronDownIcon': return <Chevron direction="down" m={m} />
    case 'ChevronLeftIcon': return <Chevron direction="left" m={m} />
    case 'ChevronRightIcon': return <Chevron direction="right" m={m} />
    case 'MinusIcon': return <Bar x={10} y={25} width={42} height={12} m={m} />
    case 'PauseIcon': return <g><Bar x={15} y={11} width={12} height={40} m={m} /><Bar x={36} y={11} width={12} height={40} m={m} /></g>
    case 'PlayIcon': return <g className="icon-glyph-play"><Solid m={m} accent vertices={[[16, 9], [53, 30], [16, 51]]} /><polygon points="17,11 48,29 43,28 19,15 19,47 17,49" fill={m.shine} opacity=".55" /><polygon points="20,45 46,30 51,30 18,49" fill={m.edge} opacity=".35" /></g>
    case 'PlusIcon': return <g><Solid m={m} vertices={[[25, 10], [37, 10], [37, 25], [52, 25], [52, 37], [37, 37], [37, 52], [25, 52], [25, 37], [10, 37], [10, 25], [25, 25]]} /><path d="M 26 11 H 36 V 13 H 28 V 27 H 11 V 26 H 26 Z M 38 26 H 51 V 28 H 38 Z" fill={m.shine} opacity=".6" /></g>
    case 'StopIcon': return <g><RoundedTile m={m} /><path d="M 19 17 H 43 Q 45 17 45 19 V 42 Q 45 44 43 44 H 19 Q 17 44 17 42 V 19 Q 17 17 19 17 Z" fill={m.accent} /><path d="M 20 18 H 42 Q 44 18 44 20 H 19 V 42 Q 18 42 18 40 V 20 Q 18 18 20 18 Z" fill={m.shine} opacity=".45" /><path d="M 19 43 H 43 V 44 H 19 Z" fill={m.inset} opacity=".55" /></g>
    case 'XMarkIcon': return <g><Solid m={m} vertices={[[15, 9], [31, 25], [47, 9], [54, 16], [38, 32], [54, 48], [47, 55], [31, 39], [15, 55], [8, 48], [24, 32], [8, 16]]} /><path d="M 10 16 L 15 11 L 31 27 L 47 11 L 52 16 L 47 14 L 31 30 L 15 14 Z" fill={m.shine} opacity=".6" /></g>
    case 'CursorArrowRaysIcon': return <g>
      <Bar x={8} y={8} width={6} height={12} m={m} />
      <g transform="rotate(-45 23 12)"><Bar x={20} y={7} width={6} height={11} m={m} /></g>
      <Bar x={6} y={25} width={10} height={6} m={m} />
      <Solid m={m} vertices={[[20, 19], [52, 34], [39, 38], [47, 50], [39, 55], [31, 43], [23, 53]]} />
      <path d="M 21 21 L 47 33 L 40 34 L 24 26 L 26 46 L 24 49 Z" fill={m.shine} opacity=".65" />
      <polygon points="39,39 46,50 44,51 37,40" fill={m.accent} />
    </g>
    default: return null
  }
}
