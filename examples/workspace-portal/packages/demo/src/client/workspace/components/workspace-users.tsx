import React, { useMemo, useState } from 'react'
import { useOptionalRenderer } from '@pactor-app/ui'
import type { WorkspaceUsersProps } from '../models/workspace-users.props.js'

function errorText(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') return error.message
  return '操作失败，请重试。'
}

function joinedAt(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

/** Member management for one workspace, backed by the portal workspace APIs. */
export function WorkspaceUsers({ workspaceId, members, users, loading = false }: WorkspaceUsersProps) {
  const renderer = useOptionalRenderer()
  const [selectedUserId, setSelectedUserId] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const memberRows = useMemo(() => {
    const byId = new Map((users ?? []).map((user) => [user.id, user]))
    return (members ?? []).map((member) => ({ member, user: byId.get(member.userId) }))
  }, [members, users])

  const memberIds = useMemo(() => new Set((members ?? []).map((member) => member.userId)), [members])
  const available = useMemo(
    () => (users ?? []).filter((user) => user.status === 'ACTIVE' && !memberIds.has(user.id)),
    [memberIds, users]
  )
  const choice = selectedUserId !== '' ? selectedUserId : (available[0]?.id ?? '')

  async function mutate(action: 'add' | 'remove', userId: string): Promise<void> {
    if (renderer === null || workspaceId === undefined) return
    setBusy(userId)
    setError(null)
    try {
      const url = `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`
      const result = await renderer.engine.execute({
        action: 'request',
        params: { method: action === 'add' ? 'PUT' : 'DELETE', url }
      })
      if (!result.ok) {
        setError(errorText(result.error))
        return
      }
      if (action === 'add') setSelectedUserId('')
      await renderer.engine.execute({ action: 'reload', params: { dataSource: 'members' } })
    } catch (cause) {
      setError(errorText(cause))
    } finally {
      setBusy(null)
    }
  }

  if (loading) {
    return <div className="workspace-users workspace-users--state">正在加载空间用户…</div>
  }

  return (
    <section className="workspace-users">
      <header className="workspace-users__header">
        <div>
          <h2>空间成员</h2>
          <p>当前共 {memberRows.length} 位成员；加入前需要先成为租户成员。</p>
        </div>
      </header>

      {error === null ? null : (
        <div className="workspace-users__error" role="alert">
          {error}
        </div>
      )}

      <div className="workspace-users__add">
        <label htmlFor="workspace-member-select">添加租户成员</label>
        <div className="workspace-users__add-row">
          <select
            id="workspace-member-select"
            value={choice}
            onChange={(event) => setSelectedUserId(event.currentTarget.value)}
            disabled={available.length === 0 || busy !== null}
          >
            {available.length === 0 ? <option value="">没有可添加的租户成员</option> : null}
            {available.map((user) => (
              <option key={user.id} value={user.id}>
                {user.displayName}（{user.username}）
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={choice === '' || busy !== null}
            onClick={() => void mutate('add', choice)}
          >
            {busy === choice ? '添加中…' : '加入空间'}
          </button>
        </div>
      </div>

      {memberRows.length === 0 ? (
        <div className="workspace-users__empty">这个空间还没有成员。</div>
      ) : (
        <div className="workspace-users__table-wrap">
          <table className="workspace-users__table">
            <thead>
              <tr>
                <th scope="col">成员</th>
                <th scope="col">账号</th>
                <th scope="col">加入时间</th>
                <th scope="col" aria-label="操作" />
              </tr>
            </thead>
            <tbody>
              {memberRows.map(({ member, user }) => (
                <tr key={member.userId}>
                  <td>
                    <span className="workspace-users__name">{user?.displayName ?? member.userId}</span>
                    {user?.email === undefined ? null : (
                      <span className="workspace-users__email">{user.email}</span>
                    )}
                  </td>
                  <td>{user?.username ?? member.userId}</td>
                  <td>{joinedAt(member.joinedAt)}</td>
                  <td className="workspace-users__row-actions">
                    <button
                      type="button"
                      className="workspace-button--danger"
                      disabled={busy !== null}
                      onClick={() => void mutate('remove', member.userId)}
                    >
                      {busy === member.userId ? '移除中…' : '移除'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
