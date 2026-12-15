import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  apiRequest,
  WORKSPACE_ROLES,
  WORKSPACE_ROLE_LABELS,
  type MeView,
  type MemberRoleRow,
  type WorkspaceMemberRow,
  type WorkspaceUserRow
} from '../../shared/api.js'
import type { WorkspaceUsersProps } from '../models/workspace-users.props.js'

function joinedAt(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleString('zh-CN', { dateStyle: 'medium', timeStyle: 'short' })
}

/** Member management for one workspace: add, remove and assign workspace roles. */
export function WorkspaceUsers({ workspaceId }: WorkspaceUsersProps) {
  const [me, setMe] = useState<MeView | undefined>()
  const [members, setMembers] = useState<WorkspaceMemberRow[]>([])
  const [users, setUsers] = useState<WorkspaceUserRow[]>([])
  const [roles, setRoles] = useState<MemberRoleRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | undefined>()
  const [selectedUserId, setSelectedUserId] = useState('')
  const [selectedRole, setSelectedRole] = useState('workspace-member')
  const [pendingRole, setPendingRole] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async (): Promise<void> => {
    if (!workspaceId) return
    try {
      setLoading(true)
      const profile = await apiRequest<MeView>('GET', '/api/auth/me')
      const [memberRows, userRows, roleRows] = await Promise.all([
        apiRequest<WorkspaceMemberRow[]>('GET', `/api/workspaces/${encodeURIComponent(workspaceId)}/members`),
        apiRequest<WorkspaceUserRow[]>('GET', '/api/iam/users'),
        apiRequest<MemberRoleRow[]>(
          'GET',
          `/api/modules/example.workspace.demo/workspaces/${encodeURIComponent(workspaceId)}/member-roles`
        )
      ])
      setMe(profile)
      setMembers(memberRows)
      setUsers(userRows)
      setRoles(roleRows)
      setError(undefined)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '加载空间成员失败')
    } finally {
      setLoading(false)
    }
  }, [workspaceId])

  useEffect(() => {
    void load()
  }, [load])

  const canManage = me?.permissions?.includes('workspace.member:manage') ?? false
  const roleByUser = useMemo(() => new Map(roles.map((row) => [row.userId, row.role])), [roles])
  const userById = useMemo(() => new Map(users.map((user) => [user.id, user])), [users])
  const memberIds = useMemo(() => new Set(members.map((member) => member.userId)), [members])
  const available = useMemo(
    () => users.filter((user) => user.status === 'ACTIVE' && !memberIds.has(user.id)),
    [memberIds, users]
  )
  const choice = selectedUserId !== '' ? selectedUserId : (available[0]?.id ?? '')

  const mutate = async (label: string, fn: () => Promise<void>): Promise<void> => {
    setBusy(label)
    setError(undefined)
    try {
      await fn()
      await load()
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '操作失败，请重试。')
    } finally {
      setBusy(null)
    }
  }

  const addMember = (): void => {
    if (!workspaceId || choice === '') return
    void mutate(`add:${choice}`, async () => {
      await apiRequest('PUT', `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(choice)}`)
      await apiRequest(
        'PUT',
        `/api/modules/example.workspace.demo/workspaces/${encodeURIComponent(workspaceId)}/member-roles/${encodeURIComponent(choice)}`,
        { role: selectedRole }
      )
      setSelectedUserId('')
    })
  }

  const setRole = (userId: string): void => {
    if (!workspaceId) return
    const role = pendingRole[userId] ?? roleByUser.get(userId) ?? 'workspace-member'
    void mutate(`role:${userId}`, async () => {
      await apiRequest(
        'PUT',
        `/api/modules/example.workspace.demo/workspaces/${encodeURIComponent(workspaceId)}/member-roles/${encodeURIComponent(userId)}`,
        { role }
      )
      setPendingRole((prev) => {
        const next = { ...prev }
        delete next[userId]
        return next
      })
    })
  }

  const removeMember = (userId: string): void => {
    if (!workspaceId) return
    void mutate(`remove:${userId}`, async () => {
      await apiRequest(
        'DELETE',
        `/api/modules/example.workspace.demo/workspaces/${encodeURIComponent(workspaceId)}/member-roles/${encodeURIComponent(userId)}`
      )
      await apiRequest('DELETE', `/api/workspaces/${encodeURIComponent(workspaceId)}/members/${encodeURIComponent(userId)}`)
    })
  }

  if (loading) {
    return <div className="workspace-users workspace-users--state">正在加载空间成员…</div>
  }

  return (
    <section className="workspace-users" data-testid="workspace-users">
      <header className="workspace-users__header">
        <div>
          <h2>空间成员与角色</h2>
          <p>
            当前共 {members.length} 位成员。当前账号角色权限：
            <strong data-testid="can-manage-members">{canManage ? '空间管理员' : '只读/普通成员'}</strong>
          </p>
        </div>
      </header>

      {error ? (
        <div className="workspace-users__error" role="alert" data-testid="workspace-users-error">
          {error}
        </div>
      ) : null}

      {canManage ? (
        <div className="workspace-users__add" data-testid="add-member-panel">
          <label htmlFor="workspace-member-select">添加租户成员</label>
          <div className="workspace-users__add-row">
            <select
              id="workspace-member-select"
              data-testid="add-member-select"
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
            <select
              data-testid="add-member-role"
              value={selectedRole}
              onChange={(event) => setSelectedRole(event.currentTarget.value)}
              disabled={busy !== null}
            >
              {WORKSPACE_ROLES.map((role) => (
                <option key={role.value} value={role.value}>
                  {role.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="add-member-submit"
              disabled={choice === '' || busy !== null}
              onClick={addMember}
            >
              {busy === `add:${choice}` ? '添加中…' : '加入空间'}
            </button>
          </div>
        </div>
      ) : (
        <div className="workspace-users__add workspace-users__readonly" data-testid="members-readonly">
          当前角色只能查看成员列表与角色，不能添加成员、移除成员或设置角色。
        </div>
      )}

      {members.length === 0 ? (
        <div className="workspace-users__empty">这个空间还没有成员。</div>
      ) : (
        <div className="workspace-users__table-wrap">
          <table className="workspace-users__table" data-testid="member-table">
            <thead>
              <tr>
                <th scope="col">成员</th>
                <th scope="col">账号</th>
                <th scope="col">角色</th>
                <th scope="col">加入时间</th>
                {canManage ? <th scope="col">操作</th> : null}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => {
                const user = userById.get(member.userId)
                const currentRole = pendingRole[member.userId] ?? roleByUser.get(member.userId) ?? ''
                return (
                  <tr key={member.userId} data-testid="member-row" data-user-id={member.userId}>
                    <td>
                      <span className="workspace-users__name">{user?.displayName ?? member.userId}</span>
                      {user?.email ? <span className="workspace-users__email">{user.email}</span> : null}
                    </td>
                    <td>{user?.username ?? member.userId}</td>
                    <td>
                      {canManage ? (
                        <select
                          data-testid="member-role-select"
                          value={currentRole === '' ? 'workspace-viewer' : currentRole}
                          disabled={busy !== null}
                          onChange={(event) => {
                            const value = event.target.value
                            setPendingRole((prev) => ({ ...prev, [member.userId]: value }))
                          }}
                        >
                          {currentRole === '' ? <option value="workspace-viewer">未设置角色</option> : null}
                          {WORKSPACE_ROLES.map((role) => (
                            <option key={role.value} value={role.value}>
                              {role.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="workspace-users__role-badge" data-testid="member-role-badge">
                          {currentRole === '' ? '未设置角色' : (WORKSPACE_ROLE_LABELS[currentRole] ?? currentRole)}
                        </span>
                      )}
                    </td>
                    <td>{joinedAt(member.joinedAt)}</td>
                    {canManage ? (
                      <td className="workspace-users__row-actions">
                        <button
                          type="button"
                          data-testid="member-role-save"
                          disabled={busy !== null}
                          onClick={() => setRole(member.userId)}
                        >
                          {busy === `role:${member.userId}` ? '保存中…' : '保存角色'}
                        </button>
                        <button
                          type="button"
                          className="workspace-button--danger"
                          data-testid="member-remove"
                          disabled={busy !== null}
                          onClick={() => removeMember(member.userId)}
                        >
                          {busy === `remove:${member.userId}` ? '移除中…' : '移除'}
                        </button>
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
