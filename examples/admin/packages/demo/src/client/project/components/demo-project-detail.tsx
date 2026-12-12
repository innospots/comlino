import React from 'react'
import type { DemoProjectDetailProps } from '../models/demo-project-detail.props.js'
import { MILESTONE_STATUS_LABELS, PROJECT_PRIORITY_LABELS, PROJECT_STATUS_LABELS } from '../project.labels.js'
import { useTranslate } from '../use-translate.js'

/**
 * Detail panel for one demo project.
 *
 * Milestones are rendered as a compact timeline; the surrounding page owns the
 * back button and the PageHeader so the component stays reusable.
 */
export function DemoProjectDetail({ project, loading = false }: DemoProjectDetailProps) {
  const t = useTranslate()

  if (loading) {
    return <div className="demo-board__state">{t('example.admin.demo.project.detail.loading', '正在加载项目详情…')}</div>
  }
  if (project === undefined) {
    return <div className="demo-board__state">{t('example.admin.demo.project.detail.missing', '未找到该项目。')}</div>
  }

  return (
    <section className="demo-detail">
      <header className="demo-detail__head">
        <div>
          <h2 className="demo-detail__title">{project.name}</h2>
          <p className="demo-detail__description">{project.description}</p>
        </div>
        <span className={`demo-tag demo-tag--${project.status}`}>
          {t(`example.admin.demo.project.status.${project.status}`, PROJECT_STATUS_LABELS[project.status])}
        </span>
      </header>

      <dl className="demo-detail__meta">
        <div>
          <dt>{t('example.admin.demo.project.detail.owner', '负责人')}</dt>
          <dd>{project.owner}</dd>
        </div>
        <div>
          <dt>{t('example.admin.demo.project.detail.priority', '优先级')}</dt>
          <dd>
            {t(
              `example.admin.demo.project.priority.${project.priority}`,
              PROJECT_PRIORITY_LABELS[project.priority]
            )}
          </dd>
        </div>
        <div>
          <dt>{t('example.admin.demo.project.detail.members', '成员')}</dt>
          <dd>{project.members}</dd>
        </div>
        <div>
          <dt>{t('example.admin.demo.project.detail.updated', '最近更新')}</dt>
          <dd>{project.updatedAt.slice(0, 10)}</dd>
        </div>
      </dl>

      <div className="demo-detail__progress">
        <div className="demo-detail__progress-head">
          <span>{t('example.admin.demo.project.detail.progress', '整体进度')}</span>
          <span>{project.progress}%</span>
        </div>
        <span className="demo-project__progress-track">
          <span className="demo-project__progress-value" style={{ width: `${project.progress}%` }} />
        </span>
      </div>

      <div className="demo-detail__tags">
        {project.tags.map((tag) => (
          <span key={tag} className="demo-chip">
            {tag}
          </span>
        ))}
      </div>

      <ol className="demo-timeline">
        {project.milestones.map((milestone) => (
          <li key={milestone.title} className={`demo-timeline__item demo-timeline__item--${milestone.status}`}>
            <span className="demo-timeline__dot" aria-hidden="true" />
            <div className="demo-timeline__body">
              <span className="demo-timeline__title">{milestone.title}</span>
              <span className="demo-timeline__meta">
                {t(
                  `example.admin.demo.milestone.${milestone.status}`,
                  MILESTONE_STATUS_LABELS[milestone.status]
                )}{' '}
                · {t('example.admin.demo.milestone.due', '截止')} {milestone.dueAt}
              </span>
            </div>
          </li>
        ))}
      </ol>
    </section>
  )
}
