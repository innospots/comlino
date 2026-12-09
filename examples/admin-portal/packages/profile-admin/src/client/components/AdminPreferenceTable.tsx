import React from 'react'
/**
 * Admin component: cross-tenant preference list.
 *
 * The shape mirrors the admin endpoint's `AdminPreferencePageVo`; it is declared
 * locally so the browser bundle never imports server types.
 */
interface AdminPreferenceRow {
  tenantId: string
  principalId: string
  displayName: string
  locale: string
  timezone: string
  updatedAt: string
}

interface AdminPreferencePage {
  items: AdminPreferenceRow[]
  total: number
}

export interface AdminPreferenceTableProps {
  preferences?: AdminPreferencePage
}

export function AdminPreferenceTable({ preferences }: AdminPreferenceTableProps) {
  const rows = preferences?.items ?? []
  return (
    <section className="profile-card">
      <h2 className="profile-card__title">用户资料（{preferences?.total ?? 0}）</h2>
      <table className="profile-table">
        <thead>
          <tr>
            <th>租户</th>
            <th>用户</th>
            <th>显示名</th>
            <th>语言</th>
            <th>时区</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.tenantId}:${row.principalId}`}>
              <td>{row.tenantId}</td>
              <td>{row.principalId}</td>
              <td>{row.displayName}</td>
              <td>{row.locale}</td>
              <td>{row.timezone}</td>
            </tr>
          ))}
          {rows.length === 0 ? (
            <tr>
              <td colSpan={5}>暂无数据</td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </section>
  )
}
