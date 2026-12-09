import React from 'react'

export interface WorkspaceNote {
  id: string
  title: string
  content: string
  createdAt: string
}

export interface WorkspaceNoteBoardProps {
  notes?: WorkspaceNote[]
}

/** Custom frontend component rendered by the Pactor page DSL. */
export function WorkspaceNoteBoard({ notes }: WorkspaceNoteBoardProps) {
  const rows = notes ?? []
  return (
    <section className="workspace-note-board">
      <header className="workspace-note-board__header">
        <span className="workspace-note-board__badge">demo package</span>
        <h2>工作空间笔记</h2>
        <p>来自 @comlino/example-workspace-demo 的自定义 React 组件与样式。</p>
      </header>
      {rows.length === 0 ? (
        <p className="workspace-note-board__empty">暂无笔记。可以通过 POST 接口新增。</p>
      ) : (
        <ul className="workspace-note-board__list">
          {rows.map((note) => (
            <li key={note.id} className="workspace-note-board__item">
              <h3>{note.title}</h3>
              <p>{note.content}</p>
              <time>{note.createdAt}</time>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
