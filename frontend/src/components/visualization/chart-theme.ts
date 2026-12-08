import type { EChartsCoreOption } from 'echarts/core'

const colorRoles: Record<string, string> = {}
const register = (role: string, colors: string) => colors.split(' ').forEach(color => { colorRoles[color] = role })
register('text', '101828')
register('text-2', '344054 5d6b8a')
register('muted', '667085 7b859a 8590a5')
register('surface', 'fff ffffff fafbff')
register('surface-2', 'f8fafe eef2f9 edf0f7')
register('accent-soft', 'eef0ff eef1ff eef4ff e3e7ff')
register('accent-border', 'a8b1ff aebaff dce1f8 c6cef0 bdc7e3')
register('border', 'e4e7ec cfd5e7 c9d2e3 acc6ec b3bdcf a5aec7 b6bfd2 d9dfec')
register('accent', '5b6cff 4859e7 4654c5 7c86ef 9ca6d4 3844ae 4054c5 6879cf 325c98 a3aaff')
register('teal', '087f7d 0ea5a4 9cd8cf')
register('teal-soft', 'edf9f7 e7f8f5')
register('purple', '8b5cf6 7252bf c7b6f1')
register('purple-soft', 'f4f0ff f2edff')
register('green', '12b76a')
register('amber', 'f79009 f0a43a a65d04')
register('amber-soft', 'fff3dd')

export function readChartTokens(element: HTMLElement): Record<string, string> {
  const styles = getComputedStyle(element)
  return Object.fromEntries([...new Set([...Object.values(colorRoles), 'on-accent'])].map(role => [role, styles.getPropertyValue(`--app-${role}`).trim()]))
}

/** Recolor presentation values only; data, layout and callbacks are preserved. */
export function themeChartOption(option: EChartsCoreOption, tokens: Record<string, string>): EChartsCoreOption {
  const walk = (value: unknown, path: string[]): unknown => {
    if (typeof value === 'string' && /^#[a-f\d]{3,8}$/i.test(value)) {
      let hex = value.slice(1).toLowerCase()
      const alpha = hex.length === 8 ? hex.slice(6) : ''
      if (alpha) hex = hex.slice(0, 6)
      const isText = path.some(part => ['label', 'textStyle', 'axisLabel', 'nameTextStyle', 'rich'].includes(part))
      const role = isText && ['fff', 'ffffff'].includes(hex) ? 'on-accent' : colorRoles[hex]
      const color = tokens[role]
      return color ? `${color}${alpha}` : value
    }
    if (Array.isArray(value)) return value.map(item => walk(item, path))
    if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, walk(item, [...path, key])]))
    return value
  }
  return walk(option, []) as EChartsCoreOption
}
