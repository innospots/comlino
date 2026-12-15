import React, { useCallback, useEffect, useState } from 'react'
import {
  apiRequest,
  navigate,
  switchWorkspace,
  workspacePath,
  type MeView,
  type WorkspaceSummary
} from '../../shared/api.js'

/** Workspace management page: list/create workspaces and role-aware action links. */
export function WorkspaceAdminBoard() {
  const [me, setMe] = useState<MeView | undefined>()
  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (): Promise<void> => {
    try {
      setLoading(true)
      const [profile, rows] = await Promise.all([
        apiRequest<MeView>('GET', '/api/auth/me'),
        apiRequest<WorkspaceSummary[]>('GET', '/api/workspaces')
      ])
      setMe(profile)
      setWorkspaces(rows)
      setError(undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载空间失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const create = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault()
    setBusy(true)
    setError(undefined)
    try {
      const tenantId = me?.scope && 'tenantId' in me.scope ? me.scope.tenantId : undefined
      if (!tenantId || !me) throw new Error('缺少租户作用域')
      const created = await apiRequest<{ id: string }>('POST', '/api/workspaces', {
        name: name.trim(),
        code: code.trim()
      })
      await switchWorkspace(tenantId, created.id)
      // Creator is automatically added as a workspace member with the admin role.
      await apiRequest('PUT', `/api/workspaces/${encodeURIComponent(created.id)}/members/${encodeURIComponent(me.id)}`)
      try {
        await apiRequest(
          'PUT',
          `/api/modules/example.workspace.demo/workspaces/${encodeURIComponent(created.id)}/member-roles/${encodeURIComponent(me.id)}`,
          { role: 'workspace-admin' }
        )
      } catch {
        // Tenant owner already has all resources; role record is best-effort.
      }
      navigate(workspacePath(created.id, '/users'))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '创建空间失败')
      setBusy(false)
    }
  }

  const activate = async (workspaceId: string): Promise<void> => {
    const tenantId = me?.scope && 'tenantId' in me.scope ? me.scope.tenantId : undefined
    if (!tenantId) return
    setBusy(true)
    setError(undefined)
    try {
      await switchWorkspace(tenantId, workspaceId)
      window.location.reload()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '切换空间失败')
      setBusy(false)
    }
  }

  const activeWorkspaceId = me?.scope && 'workspaceId' in me.scope ? me.scope.workspaceId : undefined
  const permissions = new Set(me?.permissions ?? [])

  if (loading) {
    return <div className="workspace-cards__state">正在加载工作空间…</div>
  }

  return (
    <section className="workspace-cards" data-testid="workspace-admin-board">
      <header className="workspace-cards__header">
        <div>
          <h2>工作空间管理</h2>
          <p>创建、切换空间，并进入空间成员、空间操作或空间报表页面。</p>
        </div>
      </header>
      {error ? (
        <div className="workspace-users__error" role="alert">
          {error}
        </div>
      ) : null}

      <form className="workspace-create-form" onSubmit={(event) => void create(event)}>
        <label>
          <span>空间名称</span>
          <input
            name="name"
            data-testid="workspace-name-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：产品设计组"
            required
          />
        </label>
        <label>
          <span>空间编码</span>
          <input
            name="code"
            data-testid="workspace-code-input"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="例如：design-team"
            required
          />
        </label>
        <button type="submit" disabled={busy} data-testid="workspace-create-submit">
          {busy ? '创建中…' : '创建空间'}
        </button>
      </form>

      {workspaces.length === 0 ? (
        <div className="workspace-cards__empty">
          <h3>还没有工作空间</h3>
          <p>使用上方表单创建第一个空间，然后添加成员并设置角色。</p>
        </div>
      ) : (
        <div className="workspace-cards__grid">
          {workspaces.map((workspace) => {
            const active = workspace.id === activeWorkspaceId
            const canReport = active && permissions.has('example.workspace.demo.report:read')
            const canOperate = active && permissions.has('example.workspace.demo.note:read')
            return (
              <article key={workspace.id} className="workspace-card" data-testid="workspace-card" data-workspace-id={workspace.id}>
                <div className="workspace-card__main">
                  <span className="workspace-card__top">
                    <span className="workspace-card__mark" aria-hidden="true">
                      {workspace.name.slice(0, 1).toUpperCase()}
                    </span>
                    <span className={`workspace-card__status workspace-card__status--${workspace.status.toLowerCase()}`}>
                      {workspace.status === 'ACTIVE' ? (active ? '当前空间' : '活跃') : workspace.status}
                    </span>
                  </span>
                  <span className="workspace-card__name">{workspace.name}</span>
                  <span className="workspace-card__code">{workspace.code}</span>
                  <span className="workspace-card__meta">空间 ID：{workspace.id}</span>
                </div>
                <div className="workspace-card__actions workspace-card__actions--wrap">
                  <button type="button" onClick={() => navigate(workspacePath(workspace.id))}>
                    空间详情
                  </button>
                  <button type="button" onClick={() => navigate(workspacePath(workspace.id, '/users'))}>
                    成员与角色
                  </button>
                  {!active ? (
                    <button type="button" disabled={busy} onClick={() => void activate(workspace.id)} data-testid="workspace-switch">
                      切换到此空间
                    </button>
                  ) : null}
                  {canOperate ? (
                    <button type="button" onClick={() => navigate(workspacePath(workspace.id, '/operations'))} data-testid="workspace-operations-link">
                      空间操作
                    </button>
                  ) : null}
                  {canReport ? (
                    <button type="button" onClick={() => navigate(workspacePath(workspace.id, '/report'))} data-testid="workspace-report-link">
                      空间报表
                    </button>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}
