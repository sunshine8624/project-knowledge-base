# KBase icon system

69 SVG components cover the application, documentation and brand identities.
Import from this directory; existing icon names keep their familiar React API.

```tsx
import { DocumentTextIcon, AssistantIcon } from './icons'

// Decorative icon: its parent supplies the accessible name.
<button aria-label="打开文档"><DocumentTextIcon /></button>

// Standalone illustration: pass a title for an accessible SVG image.
<AssistantIcon title="知识助手" width={64} height={64} />
```

Interface icons default to flat outlines that inherit the surrounding text
color. This includes navigation, toolbars, buttons, status and statistics cards,
feature cards, file lists, upload controls and model settings. Assistant identity
marks use solid sparkles, with a contrasting filled tile in the chat window.
`FlatIconContext.tsx` maps every public name to a flat icon; provider identities
have monochrome marks in `FlatBrandIcons.tsx`.

Animated process illustrations explicitly opt into `SculptedIconProvider`:

```tsx
import { CircleStackIcon, SculptedIconProvider } from './icons'

<SculptedIconProvider><CircleStackIcon /></SculptedIconProvider>
```

Only the dashboard principle demonstration, its pipeline objects, the guide's
animated knowledge path and interactive laboratory illustrations use this
provider. Playback, navigation and action glyphs stay flat inside these scenes.

The 3D objects have distinct front, side and bevel surfaces. Softly colored
materials share an upper-left light source and short contact shadows. Muted blue
belongs to documents, jade to storage, lilac to AI, and champagne to attention.
Each mounted object has unique gradient IDs.

`ObjectGlyphs.tsx` contains physical objects, `ControlGlyphs.tsx` contains compact
extruded controls, and `index.tsx` owns materials and accessibility. Shape geometry
uses a 64 × 64 coordinate space. Keep side faces visible at 24px and avoid thin
details for controls. `styles/icons.css` owns optical sizes and theme adaptations;
it never overrides fills on internal SVG paths.

The compatibility entry points `components/icons.tsx` and `icons/index3d.tsx`
re-export this same system, so existing imports share the same default appearance.

`FlatIconProvider` can reset a nested scene to normal interface icons.
`styles/navigation-icons.css` owns flat icon styling and theme-aware colors;
`styles/icons.css` only supplies materials and optical sizing for 3D objects.

Motion in the illustrations follows the demonstrated data flow. System
reduced-motion preferences disable these animations.

The browser favicon is `public/kbase.svg`. Page titles use the current page or
chapter followed by “KBase 知识库”.
