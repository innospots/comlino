import React from 'react'
import { useOptionalRenderer } from '@pactor-app/ui'
import type { WorkspaceDetailProps } from '../models/workspace-detail.props.js'

/** Workspace summary and role-aware links to member/operations/report pages. */
export function WorkspaceDetail({
  workspaceId,
  workspaces,
  members,
  permissions,
  loading = false,
  membersLoading = false
}: WorkspaceDetailProps) {
  const renderer = useOptionalRenderer()
  const workspace = workspaceId === undefined ? undefined : (workspaces ?? []).find((row) => row.id === workspaceId)
  const permissionSet = new Set(permissions ?? [])

  const go = (to: string): void => {
    if (renderer === null) {
      window.location.assign(to)
      return
    }
    void renderer.engine.execute({ action: 'navigate', params: { to } })
  }

  if (loading) {
    return <div className="workspace-detail workspace-detail--state">正在加载空间信息…</div>
  }

  if (workspace === undefined) {
    return (
      <div className="workspace-detail workspace-detail--state">
        <h2>未找到工作空间</h2>
        <p>该空间可能已被删除，或不属于当前租户。</p>
        <button type="button" onClick={() => go('/demo/workspaces')}>
          返回空间列表
        </button>
      </div>
    )
  }

  const memberCount = membersLoading ? '…' : String((members ?? []).length)

  return (
    <section className="workspace-detail" data-testid="workspace-detail">
      <header className="workspace-detail__hero">
        <span className="workspace-detail__mark" aria-hidden="true">
          {workspace.name.slice(0, 1).toUpperCase()}
        </span>
        <div className="workspace-detail__identity">
          <h2>{workspace.name}</h2>
          <p>
            <code>{workspace.code}</code>
            <span className={`workspace-card__status workspace-card__status--${workspace.status.toLowerCase()}`}>
              {workspace.status === 'ACTIVE' ? '活跃' : workspace.status}
            </span>
          </p>
        </div>
      </header>

      <dl className="workspace-detail__facts">
        <div>
          <dt>空间 ID</dt>
          <dd>{workspace.id}</dd>
        </div>
        <div>
          <dt>空间编码</dt>
          <dd>{workspace.code}</dd>
        </div>
        <div>
          <dt>成员数量</dt>
          <dd>{memberCount}</dd>
        </div>
        <div>
          <dt>状态</dt>
          <dd>{workspace.status === 'ACTIVE' ? '活跃' : workspace.status}</dd>
        </div>
      </dl>

      <div className="workspace-detail__actions">
        {permissionSet.has('workspace.member:list') ? (
          <button type="button" onClick={() => go(`/demo/workspaces/${workspace.id}/users`)} data-testid="detail-users-link">
            成员与角色
          </button>
        ) : null}
        {permissionSet.has('example.workspace.demo.note:read') ? (
          <button type="button" onClick={() => go(`/demo/workspaces/${workspace.id}/operations`)} data-testid="detail-operations-link">
            空间操作
          </button>
        ) : null}
        {permissionSet.has('example.workspace.demo.report:read') ? (
          <button type="button" onClick={() => go(`/demo/workspaces/${workspace.id}/report`)} data-testid="detail-report-link">
            空间报表
          </button>
        ) : null}
        <button type="button" className="workspace-button--secondary" onClick={() => go('/demo/workspaces')}>
          返回空间列表
        </button>
      </div>
    </section>
  )
}
