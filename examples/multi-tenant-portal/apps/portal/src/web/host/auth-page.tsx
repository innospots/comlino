import React, { useState } from 'react'

interface MultiTenantAuthProps {
  mode?: 'login' | 'register'
}

function readCsrfToken(): string | undefined {
  if (typeof document === 'undefined') return undefined
  for (const part of document.cookie.split(';')) {
    const trimmed = part.trim()
    if (trimmed.startsWith('comlino_csrf=')) {
      return decodeURIComponent(trimmed.slice('comlino_csrf='.length))
    }
  }
  return undefined
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const headers: Record<string, string> = {
    'content-type': 'application/json',
    accept: 'application/json'
  }
  const csrf = readCsrfToken()
  if (csrf) headers['x-comlino-csrf'] = csrf
  const response = await fetch(url, {
    method: 'POST',
    headers,
    credentials: 'include',
    body: JSON.stringify(body)
  })
  const payload = (await response.json().catch(() => undefined)) as
    | { success?: boolean; data?: T; message?: string }
    | undefined
  if (!response.ok || payload?.success !== true) {
    throw new Error(payload?.message ?? `请求失败 (${response.status})`)
  }
  return payload.data as T
}

/** Login / register form used by the multi-tenant example. */
export function MultiTenantAuth({ mode = 'login' }: MultiTenantAuthProps) {
  const isLogin = mode === 'login'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [busy, setBusy] = useState(false)

  const submit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      if (isLogin) {
        await postJson('/api/auth/login', { username: username.trim(), password })
      } else {
        await postJson('/api/auth/register', {
          username: username.trim(),
          password,
          ...(displayName.trim() !== '' ? { displayName: displayName.trim() } : {})
        })
        await postJson('/api/auth/login', { username: username.trim(), password })
      }
      window.location.assign('/')
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败')
      setBusy(false)
    }
  }

  return (
    <main className="mt-auth-page">
      <form className="mt-auth-card" onSubmit={(event) => void submit(event)} data-testid="auth-form">
        <h1>{isLogin ? '登录多租户 Portal' : '注册账号'}</h1>
        <p>
          {isLogin
            ? '登录后将进入最近访问的企业；没有记录时进入选择企业页面。'
            : '注册新账号后即可创建企业或接受企业邀请。'}
        </p>
        {error ? (
          <div className="mt-auth-error" role="alert" data-testid="auth-error">
            {error}
          </div>
        ) : null}
        <label>
          <span>用户名</span>
          <input
            name="username"
            data-testid="auth-username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            required
          />
        </label>
        {!isLogin ? (
          <label>
            <span>显示名称</span>
            <input
              name="displayName"
              data-testid="auth-display-name"
              value={displayName}
              onChange={(event) => setDisplayName(event.target.value)}
              placeholder="可选"
            />
          </label>
        ) : null}
        <label>
          <span>密码</span>
          <input
            name="password"
            type="password"
            data-testid="auth-password"
            autoComplete={isLogin ? 'current-password' : 'new-password'}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>
        <button type="submit" disabled={busy} data-testid="auth-submit">
          {isLogin ? '登录' : '注册并登录'}
        </button>
        <p className="mt-auth-switch">
          {isLogin ? (
            <a href="/register" data-testid="auth-switch">
              还没有账号？去注册
            </a>
          ) : (
            <a href="/login" data-testid="auth-switch">
              已有账号？去登录
            </a>
          )}
        </p>
      </form>
    </main>
  )
}
