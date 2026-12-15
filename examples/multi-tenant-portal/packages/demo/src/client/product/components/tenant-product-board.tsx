import React, { useEffect, useState } from 'react'
import {
  apiRequest,
  navigate,
  type MemberRow,
  type ProductRow,
  type TenantSummary
} from '../../shared/api.js'

interface MeView {
  id: string
  username: string
  scope: { type: string; tenantId?: string }
}

/** Current tenant products + invite form + member list. */
export function TenantProductBoard() {
  const [me, setMe] = useState<MeView | undefined>()
  const [tenant, setTenant] = useState<TenantSummary | undefined>()
  const [products, setProducts] = useState<ProductRow[]>([])
  const [members, setMembers] = useState<MemberRow[]>([])
  const [error, setError] = useState<string | undefined>()
  const [productName, setProductName] = useState('')
  const [productDescription, setProductDescription] = useState('')
  const [inviteIdentity, setInviteIdentity] = useState('')
  const [inviteToken, setInviteToken] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  const tenantId = me?.scope.tenantId

  const loadProducts = async (): Promise<void> => {
    try {
      const rows = await apiRequest<ProductRow[]>('GET', '/api/modules/example.multi-tenant.demo/products')
      setProducts(rows)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载产品失败')
    }
  }

  const loadMembers = async (id: string): Promise<void> => {
    try {
      setMembers(await apiRequest<MemberRow[]>('GET', `/api/tenants/${id}/members`))
    } catch {
      setMembers([])
    }
  }

  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const profile = await apiRequest<MeView>('GET', '/api/auth/me')
        if (cancelled) return
        setMe(profile)
        const tenants = await apiRequest<TenantSummary[]>('GET', '/api/tenants')
        if (cancelled) return
        const currentId = 'tenantId' in profile.scope ? profile.scope.tenantId : undefined
        const current = tenants.find((item) => item.id === currentId)
        setTenant(current)
        await loadProducts()
        if (currentId) await loadMembers(currentId)
        setError(undefined)
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载企业数据失败')
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const createProduct = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      await apiRequest('POST', '/api/modules/example.multi-tenant.demo/products', {
        name: productName.trim(),
        ...(productDescription.trim() !== '' ? { description: productDescription.trim() } : {})
      })
      setProductName('')
      setProductDescription('')
      await loadProducts()
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建产品失败')
    } finally {
      setBusy(false)
    }
  }

  const invite = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    if (!tenantId) return
    setBusy(true)
    setError(undefined)
    setInviteToken(undefined)
    try {
      const result = await apiRequest<{ id: string; token: string }>(
        'POST',
        `/api/tenants/${tenantId}/invitations`,
        { identity: inviteIdentity.trim(), roleTemplateRef: 'owner' }
      )
      setInviteToken(result.token)
      setInviteIdentity('')
      await loadMembers(tenantId)
    } catch (err) {
      setError(err instanceof Error ? err.message : '邀请成员失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mt-board" data-testid="tenant-products">
      <header className="mt-board__header">
        <div>
          <h1 data-testid="current-tenant">{tenant ? tenant.name : '未选择企业'}</h1>
          <p>当前企业数据范围内的产品；不同企业之间的数据互不可见。</p>
        </div>
        <button
          type="button"
          className="mt-button"
          data-testid="switch-tenant-link"
          onClick={() => navigate('/demo/select-tenant')}
        >
          切换 / 创建企业
        </button>
      </header>
      {error ? <div className="mt-alert" role="alert">{error}</div> : null}
      <div className="mt-board__grid">
        <div className="mt-card">
          <h2>企业产品</h2>
          {products.length === 0 ? (
            <p data-testid="product-empty">当前企业还没有产品。</p>
          ) : (
            <ul className="mt-list" data-testid="product-list">
              {products.map((product) => (
                <li key={product.id} className="mt-list__row" data-testid="product-item">
                  <div>
                    <strong data-testid="product-name">{product.name}</strong>
                    {product.description ? <span className="mt-muted">{product.description}</span> : null}
                  </div>
                  <span className="mt-badge">{product.status}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <form className="mt-card" onSubmit={(event) => void createProduct(event)}>
          <h2>新增产品</h2>
          <label className="mt-field">
            <span>产品名称</span>
            <input
              name="productName"
              data-testid="product-name-input"
              value={productName}
              onChange={(event) => setProductName(event.target.value)}
              placeholder="例如：智能风控 API"
              required
            />
          </label>
          <label className="mt-field">
            <span>产品描述</span>
            <input
              name="productDescription"
              data-testid="product-description-input"
              value={productDescription}
              onChange={(event) => setProductDescription(event.target.value)}
              placeholder="可选"
            />
          </label>
          <button className="mt-button mt-button--primary" type="submit" disabled={busy} data-testid="product-create">
            创建产品
          </button>
        </form>
        <form className="mt-card" onSubmit={(event) => void invite(event)}>
          <h2>邀请成员加入企业</h2>
          <label className="mt-field">
            <span>被邀请人（用户名或邮箱）</span>
            <input
              name="inviteIdentity"
              data-testid="invite-identity-input"
              value={inviteIdentity}
              onChange={(event) => setInviteIdentity(event.target.value)}
              placeholder="例如：bob"
              required
            />
          </label>
          <button className="mt-button mt-button--primary" type="submit" disabled={busy} data-testid="invite-submit">
            生成邀请
          </button>
          {inviteToken ? (
            <div className="mt-token">
              <span>邀请令牌：</span>
              <code data-testid="invite-token">{inviteToken}</code>
            </div>
          ) : null}
        </form>
        <div className="mt-card">
          <h2>企业成员</h2>
          {members.length === 0 ? (
            <p>暂无成员数据</p>
          ) : (
            <ul className="mt-list" data-testid="member-list">
              {members.map((member) => (
                <li key={member.id} className="mt-list__row" data-testid="member-item">
                  <span>{member.userId}</span>
                  <span className="mt-badge">{member.status}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-muted">
            被邀请人登录后可通过 <a href="/demo/accept-invitation">接受邀请</a> 页面加入企业。
          </p>
        </div>
      </div>
    </section>
  )
}
