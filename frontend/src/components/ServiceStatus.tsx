import { useEffect, useState } from 'react'

type HealthStatus = 'checking' | 'online' | 'offline'
const labels: Record<HealthStatus, string> = { checking: '连接检查中', online: '服务运行中', offline: '服务未连接' }

export default function ServiceStatus() {
  const [status, setStatus] = useState<HealthStatus>('checking')
  const [retry, setRetry] = useState(0)

  useEffect(() => {
    let disposed = false
    let activeRequest: AbortController | undefined
    let requestTimeout: ReturnType<typeof setTimeout> | undefined
    const check = async () => {
      if (document.hidden || activeRequest) return
      const controller = new AbortController()
      activeRequest = controller
      requestTimeout = setTimeout(() => controller.abort(), 8000)
      try {
        const response = await fetch('/api/health', { signal: controller.signal, cache: 'no-store' })
        const data = response.ok ? await response.json() : null
        if (!disposed) setStatus(data?.status === 'ok' ? 'online' : 'offline')
      } catch { if (!disposed) setStatus('offline') }
      finally { clearTimeout(requestTimeout); activeRequest = undefined }
    }
    void check()
    const interval = setInterval(() => { void check() }, 30000)
    const onVisible = () => { if (!document.hidden) void check() }
    document.addEventListener('visibilitychange', onVisible)
    return () => { disposed = true; clearInterval(interval); clearTimeout(requestTimeout); activeRequest?.abort(); document.removeEventListener('visibilitychange', onVisible) }
  }, [retry])

  return <button type="button" className={`workspace-service-status is-${status}`} title="后端服务连接状态，点击重新检查" aria-label={`${labels[status]}，点击重新检查`} onClick={() => { setStatus('checking'); setRetry(value => value + 1) }}><span className="workspace-service-dot" aria-hidden="true" /><span role="status">{labels[status]}</span></button>
}
