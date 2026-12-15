import React, { useEffect, useState } from 'react'
import { apiRequest, navigate, switchTenant } from '../../shared/api.js'

/** Accept an invitation token and enter the joined tenant. */
export function InvitationAcceptBoard() {
  const [token, setToken] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const fromQuery = new URLSearchParams(window.location.search).get('token')
    if (fromQuery) setToken(fromQuery)
  }, [])

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const result = await apiRequest<{ tenantId: string }>('POST', '/api/invitations/accept', {
        token: token.trim()
      })
      await switchTenant(result.tenantId)
      navigate('/demo/products')
    } catch (err) {
      setError(err instanceof Error ? err.message : '接受邀请失败')
      setBusy(false)
    }
  }

  return (
    <section className="mt-board" data-testid="invitation-accept">
      <header className="mt-board__header">
        <h1>接受企业邀请</h1>
        <p>登录被邀请的账号后，输入邀请令牌加入企业。</p>
      </header>
      {error ? <div className="mt-alert" role="alert">{error}</div> : null}
      <form className="mt-card" onSubmit={(event) => void submit(event)}>
        <label className="mt-field">
          <span>邀请令牌</span>
          <input
            name="token"
            data-testid="invitation-token-input"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            required
          />
        </label>
        <button className="mt-button mt-button--primary" type="submit" disabled={busy} data-testid="invitation-accept-submit">
          接受邀请并进入企业
        </button>
      </form>
    </section>
  )
}
