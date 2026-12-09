import React from 'react'

export interface ProjectTask {
  id: string
  title: string
  detail: string
  status: 'OPEN' | 'DONE'
  createdAt: string
}

export interface ProjectTaskBoardProps {
  tasks?: ProjectTask[]
}

/** Custom frontend component rendered by the Pactor page DSL. */
export function ProjectTaskBoard({ tasks }: ProjectTaskBoardProps) {
  const rows = tasks ?? []
  const open = rows.filter((task) => task.status === 'OPEN').length
  return (
    <section className="project-task-board">
      <header className="project-task-board__header">
        <span className="project-task-board__badge">demo package</span>
        <h2>项目任务</h2>
        <p>来自 @comlino/example-project-demo 的领域后端、自定义组件、样式与图片。</p>
        <dl className="project-task-board__stats">
          <div>
            <dt>全部</dt>
            <dd>{rows.length}</dd>
          </div>
          <div>
            <dt>进行中</dt>
            <dd>{open}</dd>
          </div>
        </dl>
      </header>
      {rows.length === 0 ? (
        <p className="project-task-board__empty">暂无任务。可以通过 POST 接口新增。</p>
      ) : (
        <ul className="project-task-board__list">
          {rows.map((task) => (
            <li key={task.id} className={`project-task-board__item project-task-board__item--${task.status.toLowerCase()}`}>
              <div className="project-task-board__item-head">
                <h3>{task.title}</h3>
                <span className="project-task-board__status">{task.status === 'DONE' ? '已完成' : '进行中'}</span>
              </div>
              <p>{task.detail}</p>
              <time>{task.createdAt}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
