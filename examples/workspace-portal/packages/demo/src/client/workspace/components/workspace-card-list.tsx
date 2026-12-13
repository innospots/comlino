import React from 'react'
import { useOptionalRenderer } from '@pactor-app/ui'
import type { WorkspaceCardListProps } from '../models/workspace-card-list.props.js'
import type { WorkspaceSummary } from '../models/workspace.js'

function navigate(renderer: ReturnType<typeof useOptionalRenderer>, to: string): void {
  if (renderer === null) {
    window.location.assign(to)
    return
  }
  void renderer.engine.execute({ action: 'navigate', params: { to } })
}

function statusLabel(status: string): string {
  if (status === 'ACTIVE') return '活跃'
  if (status === 'DISABLED') return '已停用'
  return status
}

/** Card grid for the tenant's workspaces, with links into detail and users. */
export function WorkspaceCardList({ workspaces, loading = false }: WorkspaceCardListProps) {
  const items = workspaces ?? []

  if (loading) {
    return (
      <section className="workspace-cards" aria-busy="true">
        <div className="workspace-cards__state">正在加载工作空间…</div>
      </section>
    )
  }

  if (items.length === 0) {
    return (
      <section className="workspace-cards">
        <div className="workspace-cards__empty">
          <h3>还没有工作空间</h3>
          <p>使用上方的表单创建第一个空间，然后添加成员开始协作。</p>
        </div>
      </section>
    )
  }

  return (
    <section className="workspace-cards" aria-label="工作空间列表">
      <header className="workspace-cards__header">
        <div>
          <h2>全部空间</h2>
          <p>共 {items.length} 个工作空间</p>
        </div>
      </header>
      <div className="workspace-cards__grid">
        {items.map((workspace) => (
          <WorkspaceCard key={workspace.id} workspace={workspace} />
        ))}
      </div>
    </section>
  )
}

function WorkspaceCard({ workspace }: { workspace: WorkspaceSummary }) {
  const renderer = useOptionalRenderer()
  const openDetail = (): void => navigate(renderer, `/demo/workspaces/${workspace.id}`)

  return (
    <article className="workspace-card">
      <button type="button" className="workspace-card__main" onClick={openDetail}>
        <span className="workspace-card__top">
          <span className="workspace-card__mark" aria-hidden="true">
            {workspace.name.slice(0, 1).toUpperCase()}
          </span>
          <span className={`workspace-card__status workspace-card__status--${workspace.status.toLowerCase()}`}>
            {statusLabel(workspace.status)}
          </span>
        </span>
        <span className="workspace-card__name">{workspace.name}</span>
        <span className="workspace-card__code">{workspace.code}</span>
        <span className="workspace-card__meta">空间 ID：{workspace.id}</span>
      </button>
      <div className="workspace-card__actions">
        <button type="button" onClick={openDetail}>
          空间详情
        </button>
        <button
          type="button"
          onClick={() => navigate(renderer, `/demo/workspaces/${workspace.id}/users`)}
        >
          空间用户
        </button>
      </div>
    </article>
  )
}
