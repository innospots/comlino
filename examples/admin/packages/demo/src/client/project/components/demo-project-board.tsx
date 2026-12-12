import React from 'react'
import { useOptionalRenderer } from '@pactor-app/ui'
import type { DemoProjectBoardProps } from '../models/demo-project-board.props.js'
import { PROJECT_PRIORITY_LABELS, PROJECT_STATUS_LABELS } from '../project.labels.js'
import { useTranslate } from '../use-translate.js'

/**
 * Board of demo projects.
 *
 * The component is a Pactor client component: it receives the endpoint VO as
 * props and keeps its model types local, so the browser bundle never imports
 * server code. Opening a card goes through the Pactor action engine, which keeps
 * in-app navigation inside the SPA; a missing renderer falls back to a normal
 * location change (for isolated rendering and tests).
 */
export function DemoProjectBoard({ projects, loading = false }: DemoProjectBoardProps) {
  const renderer = useOptionalRenderer()
  const t = useTranslate()
  const items = projects?.items ?? []
  const summary = projects?.summary

  const openProject = (projectId: string): void => {
    const to = `/demo/projects/${projectId}`
    if (renderer === null) {
      window.location.assign(to)
      return
    }
    void renderer.engine.execute({ action: 'navigate', params: { to } })
  }

  return (
    <section className="demo-board">
      <div className="demo-board__summary">
        <SummaryStat label={t('example.admin.demo.project.summary.total', '全部项目')} value={summary?.total ?? 0} />
        <SummaryStat
          label={t('example.admin.demo.project.summary.active', '进行中')}
          value={summary?.active ?? 0}
          tone="active"
        />
        <SummaryStat
          label={t('example.admin.demo.project.summary.paused', '已暂停')}
          value={summary?.paused ?? 0}
          tone="paused"
        />
        <SummaryStat
          label={t('example.admin.demo.project.summary.done', '已完成')}
          value={summary?.done ?? 0}
          tone="done"
        />
      </div>

      {loading ? (
        <div className="demo-board__state">{t('example.admin.demo.project.loading', '正在加载项目…')}</div>
      ) : null}

      {!loading && items.length === 0 ? (
        <div className="demo-board__state">
          {t('example.admin.demo.project.empty', '没有匹配的项目，调整筛选条件后再试。')}
        </div>
      ) : null}

      {!loading && items.length > 0 ? (
        <div className="demo-board__grid">
          {items.map((project) => (
            <button
              key={project.projectId}
              type="button"
              className="demo-project"
              onClick={() => openProject(project.projectId)}
            >
              <span className="demo-project__head">
                <span className="demo-project__name">{project.name}</span>
                <span className={`demo-tag demo-tag--${project.status}`}>
                  {t(`example.admin.demo.project.status.${project.status}`, PROJECT_STATUS_LABELS[project.status])}
                </span>
              </span>
              <span className="demo-project__meta">
                <span>
                  {t('example.admin.demo.project.owner', '负责人：')}
                  {project.owner}
                </span>
                <span>
                  {t('example.admin.demo.project.priority', '优先级：')}
                  {t(
                    `example.admin.demo.project.priority.${project.priority}`,
                    PROJECT_PRIORITY_LABELS[project.priority]
                  )}
                </span>
                <span>
                  {t('example.admin.demo.project.members', '成员：')}
                  {project.members}
                </span>
              </span>
              <span
                className="demo-project__progress"
                aria-label={`${t('example.admin.demo.project.progress', '进度')} ${project.progress}%`}
              >
                <span className="demo-project__progress-track">
                  <span className="demo-project__progress-value" style={{ width: `${project.progress}%` }} />
                </span>
                <span className="demo-project__progress-text">{project.progress}%</span>
              </span>
              <span className="demo-project__tags">
                {project.tags.map((tag) => (
                  <span key={tag} className="demo-chip">
                    {tag}
                  </span>
                ))}
              </span>
              <span className="demo-project__footer">
                <span>{project.projectId}</span>
                <span>
                  {t('example.admin.demo.project.updated', '更新于')} {project.updatedAt.slice(0, 10)}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </section>
  )
}

interface SummaryStatProps {
  label: string
  value: number
  tone?: 'active' | 'paused' | 'done'
}

function SummaryStat({ label, value, tone }: SummaryStatProps) {
  return (
    <div className={`demo-stat${tone === undefined ? '' : ` demo-stat--${tone}`}`}>
      <span className="demo-stat__value">{value}</span>
      <span className="demo-stat__label">{label}</span>
    </div>
  )
}
