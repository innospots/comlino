import React, { useEffect, useState } from 'react'
import { apiRequest, navigate, switchTenant, type TenantSummary } from '../../shared/api.js'

/** Tenant selection + create-enterprise page. */
export function TenantSelectorBoard() {
  const [tenants, setTenants] = useState<TenantSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async (): Promise<void> => {
    try {
      setLoading(true)
      const rows = await apiRequest<TenantSummary[]>('GET', '/api/tenants')
      setTenants(rows)
      setError(undefined)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载企业失败')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  const enter = async (tenantId: string): Promise<void> => {
    setBusy(true)
    setError(undefined)
    try {
      await switchTenant(tenantId)
      navigate('/demo/products')
    } catch (err) {
      setError(err instanceof Error ? err.message : '切换企业失败')
      setBusy(false)
    }
  }

  const create = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const created = await apiRequest<{ id: string }>('POST', '/api/tenants', {
        name: name.trim(),
        code: code.trim(),
        type: 'ENTERPRISE'
      })
      await switchTenant(created.id)
      navigate('/demo/products')
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建企业失败')
      setBusy(false)
    }
  }

  return (
    <section className="mt-board" data-testid="tenant-selector">
      <header className="mt-board__header">
        <div>
          <h1>选择企业</h1>
          <p>选择你已加入的企业，或创建一个新的企业（新企业就是一个新租户）。</p>
        </div>
        <a href="/demo/accept-invitation">已有邀请令牌？接受邀请</a>
      </header>
      {error ? <div className="mt-alert" role="alert">{error}</div> : null}
      <div className="mt-board__grid">
        <div className="mt-card">
          <h2>我的企业</h2>
          {loading ? (
            <p>加载中…</p>
          ) : tenants.length === 0 ? (
            <p data-testid="tenant-empty">你还没有加入任何企业，请先创建一个企业。</p>
          ) : (
            <ul className="mt-list">
              {tenants.map((tenant) => (
                <li key={tenant.id} className="mt-list__row" data-testid="tenant-item">
                  <div>
                    <strong>{tenant.name}</strong>
                    <span className="mt-muted">{tenant.code}</span>
                  </div>
                  <button
                    type="button"
                    className="mt-button mt-button--primary"
                    disabled={busy}
                    data-testid="tenant-enter"
                    data-tenant-id={tenant.id}
                    onClick={() => void enter(tenant.id)}
                  >
                    进入企业
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <form className="mt-card" onSubmit={(event) => void create(event)}>
          <h2>创建新企业</h2>
          <label className="mt-field">
            <span>企业名称</span>
            <input
              name="name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：星河科技"
              required
            />
          </label>
          <label className="mt-field">
            <span>企业编码</span>
            <input
              name="code"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              placeholder="例如：xinghe"
              required
            />
          </label>
          <button className="mt-button mt-button--primary" type="submit" disabled={busy}>
            创建并进入企业
          </button>
        </form>
      </div>
    </section>
  )
}
