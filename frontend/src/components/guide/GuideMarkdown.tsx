import { Children, isValidElement, memo, useEffect, useId, useState, type ReactNode } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Link } from 'react-router-dom'
import { CheckIcon, ClipboardDocumentIcon } from '../icons'
import { headingId } from '../../content/guide'
import GuideFigure from './GuideFigure'
import { useTheme } from '../theme/ThemeProvider'
import AnimatedMermaid from './AnimatedMermaid'

let mermaidQueue = Promise.resolve('')
let mermaidModule: ReturnType<typeof importMermaid> | undefined

async function importMermaid() {
  const { default: mermaid } = await import('mermaid')
  return mermaid
}

function initializeMermaid(mermaid: Awaited<ReturnType<typeof importMermaid>>) {
  const styles = getComputedStyle(document.documentElement)
  const color = (role: string) => styles.getPropertyValue(`--app-${role}`).trim()
  mermaid.initialize({
    startOnLoad: false,
    securityLevel: 'strict',
    suppressErrorRendering: true,
    theme: 'base',
    fontFamily: 'system-ui, -apple-system, sans-serif',
    themeVariables: {
      primaryColor: color('accent-soft'), primaryTextColor: color('text'), primaryBorderColor: color('accent-border'),
      lineColor: color('muted'), secondaryColor: color('teal-soft'), tertiaryColor: color('surface'),
      fontSize: '16px', clusterBkg: color('surface-2'), clusterBorder: color('border'),
      nodeBorder: color('accent-border'), mainBkg: color('accent-soft'), textColor: color('text'),
      actorBkg: color('surface'), actorBorder: color('border'), actorTextColor: color('text'),
      signalColor: color('text-2'), labelBoxBkgColor: color('surface-2'), labelTextColor: color('text'),
      edgeLabelBackground: color('surface-2'), background: color('surface'),
    },
    flowchart: { curve: 'basis', padding: 22, nodeSpacing: 35, rankSpacing: 45, useMaxWidth: true },
  })
}

function Diagram({ source }: { source: string }) {
  const { resolvedTheme } = useTheme()
  const id = useId().replace(/:/g, '')
  const [svg, setSvg] = useState('')
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    setSvg('')
    setFailed(false)
    const render = async () => {
      mermaidModule ??= importMermaid()
      const mermaid = await mermaidModule
      if (!active) return ''
      initializeMermaid(mermaid)
      const { svg } = await mermaid.render(`guide-diagram-${id}`, source)
      if (active) setSvg(svg)
      return svg
    }
    mermaidQueue = mermaidQueue.then(render, render).catch(() => {
      if (active) setFailed(true)
      return ''
    })
    return () => { active = false }
  }, [id, source, resolvedTheme])
  if (failed) return <div className="guide-diagram-error">图表暂时无法渲染，流程定义如下：<pre>{source}</pre></div>
  if (!svg) return <div className="guide-diagram-loading" role="status">正在绘制流程图…</div>
  const title = source.match(/^%% title: (.+)$/m)?.[1] || '项目流程与结构图'
  return <AnimatedMermaid svg={svg} title={title} />
}

function textContent(children: ReactNode): string {
  return Children.toArray(children).map(child => isValidElement<{ children?: ReactNode }>(child) ? textContent(child.props.children) : String(child)).join('')
}

function CodeBlock({ children }: { children: ReactNode }) {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const source = textContent(children)
  const child = Children.toArray(children)[0]
  const language = isValidElement<{ className?: string }>(child) ? child.props.className?.replace('language-', '') : ''
  useEffect(() => {
    if (!copied && !failed) return
    const timeout = window.setTimeout(() => { setCopied(false); setFailed(false) }, 2000)
    return () => window.clearTimeout(timeout)
  }, [copied, failed])
  return (
    <div className="guide-code-block">
      <div className="guide-code-heading"><span>{language || 'code'}</span><button type="button" onClick={async () => {
        try { await navigator.clipboard.writeText(source); setCopied(true) } catch { setFailed(true) }
      }}>{copied ? <CheckIcon /> : <ClipboardDocumentIcon />}{copied ? '已复制' : failed ? '请手动复制' : '复制代码'}</button></div>
      <pre>{children}</pre>
    </div>
  )
}

function GuideMarkdown({ content }: { content: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    h2: ({ children }) => <h2 id={headingId(textContent(children))}>{children}</h2>,
    h3: ({ children }) => <h3 id={headingId(textContent(children))}>{children}</h3>,
    h4: ({ children }) => {
      const text = textContent(children)
      const question = /^(Q\d{2})｜/.exec(text)
      return <h4 id={question ? `interview-${question[1].toLowerCase()}` : headingId(text)}>{children}</h4>
    },
    a: ({ href, children }) => href?.startsWith('/') && !href.startsWith('/guide/reference/')
      ? <Link to={href}>{children}</Link>
      : <a href={href} target={href?.startsWith('http') ? '_blank' : undefined} rel={href?.startsWith('http') ? 'noopener noreferrer' : undefined}>{children}</a>,
    img: ({ src, alt }) => <GuideFigure title={alt || '原理图解'} kind="image"><img src={src} alt={alt || ''} loading="lazy" /></GuideFigure>,
    p: ({ node, children }) => node?.children.some(child => child.type === 'element' && child.tagName === 'img') ? <div>{children}</div> : <p>{children}</p>,
    pre: ({ children }) => {
      const child = Children.toArray(children)[0]
      if (isValidElement<{ className?: string; children?: ReactNode }>(child) && child.props.className === 'language-mermaid') return <Diagram source={textContent(child.props.children)} />
      return <CodeBlock>{children}</CodeBlock>
    },
    table: ({ children }) => <div className="guide-table-scroll"><table>{children}</table></div>,
  }}>{content}</ReactMarkdown>
}

export default memo(GuideMarkdown)
