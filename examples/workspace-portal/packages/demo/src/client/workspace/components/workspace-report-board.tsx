import React from 'react'

export interface WorkspaceReportProps {
  workspaceId?: string
  report?: {
    workspaceId: string
    totalNotes: number
    activeNotes: number
    latestNotes: Array<{ id: string; title: string; createdAt: string }>
    generatedAt: string
  }
  loading?: boolean
}

/** Workspace-scoped report view rendered by the report page. */
export function WorkspaceReportBoard({ workspaceId, report, loading = false }: WorkspaceReportProps) {
  if (loading) {
    return <div className="workspace-detail workspace-detail--state">正在加载空间报表…</div>
  }
  if (!report) {
    return (
      <div className="workspace-detail workspace-detail--state" data-testid="workspace-report-empty">
        当前空间没有可查看的报表数据。
      </div>
    )
  }
  return (
    <section className="workspace-report" data-testid="workspace-report">
      <header className="workspace-report__header">
        <h2>空间数据报表</h2>
        <p>
          报表范围：<code>{workspaceId ?? report.workspaceId}</code>，仅当前空间成员可查看。
        </p>
      </header>
      <dl className="workspace-detail__facts">
        <div>
          <dt>空间笔记总数</dt>
          <dd data-testid="report-total-notes">{report.totalNotes}</dd>
        </div>
        <div>
          <dt>活跃笔记数</dt>
          <dd data-testid="report-active-notes">{report.activeNotes}</dd>
        </div>
        <div>
          <dt>生成时间</dt>
          <dd>{new Date(report.generatedAt).toLocaleString('zh-CN')}</dd>
        </div>
      </dl>
      <div className="workspace-report__latest">
        <h3>最近笔记</h3>
        {report.latestNotes.length === 0 ? (
          <p data-testid="report-latest-empty">当前空间暂无笔记。</p>
        ) : (
          <ul data-testid="report-latest-list">
            {report.latestNotes.map((note) => (
              <li key={note.id}>{note.title}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
