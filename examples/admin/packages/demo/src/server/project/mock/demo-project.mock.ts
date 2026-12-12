import type { DemoProjectModel } from '../domain/model/demo-project.model.js'

/**
 * Deterministic mock data for the demo extension.
 *
 * The API is intentionally database-free: it shows how an extension can own a
 * complete vertical slice (pages, components, endpoints) without registering an
 * entity or a migration. Replace this module with a repository-backed service in
 * a real domain.
 */
export const DEMO_PROJECT_FIXTURES: readonly DemoProjectModel[] = [
  {
    projectId: 'prj-orbit',
    name: 'Orbit 运营工作台',
    owner: '林知夏',
    status: 'active',
    priority: 'high',
    progress: 72,
    members: 8,
    tags: ['运营', '工作台'],
    updatedAt: '2026-12-10T09:20:00.000Z',
    description: '面向运营团队的统一工作台：聚合租户健康度、任务看板与审核队列。',
    milestones: [
      { title: '需求评审', status: 'done', dueAt: '2026-11-08' },
      { title: '租户健康度看板', status: 'done', dueAt: '2026-11-26' },
      { title: '审核队列联动', status: 'active', dueAt: '2026-12-18' },
      { title: '灰度发布', status: 'pending', dueAt: '2026-12-30' }
    ]
  },
  {
    projectId: 'prj-atlas',
    name: 'Atlas 权限治理',
    owner: '周开阳',
    status: 'active',
    priority: 'high',
    progress: 58,
    members: 6,
    tags: ['IAM', '安全'],
    updatedAt: '2026-12-09T16:05:00.000Z',
    description: '梳理平台角色与资源授权边界，补齐跨租户操作的审计证据链。',
    milestones: [
      { title: '资源清单盘点', status: 'done', dueAt: '2026-11-15' },
      { title: '默认拒绝校验', status: 'done', dueAt: '2026-11-29' },
      { title: '越权用例回归', status: 'active', dueAt: '2026-12-20' },
      { title: '治理报告', status: 'pending', dueAt: '2027-01-09' }
    ]
  },
  {
    projectId: 'prj-keystone',
    name: 'Keystone 数据迁移',
    owner: '陈叙白',
    status: 'paused',
    priority: 'medium',
    progress: 34,
    members: 4,
    tags: ['数据', '迁移'],
    updatedAt: '2026-12-05T11:40:00.000Z',
    description: '把历史租户配置迁移到新模型，等待业务方确认字段映射后继续。',
    milestones: [
      { title: '字段映射草案', status: 'done', dueAt: '2026-11-20' },
      { title: '样本库演练', status: 'active', dueAt: '2026-12-12' },
      { title: '停机窗口确认', status: 'pending', dueAt: '2027-01-05' }
    ]
  },
  {
    projectId: 'prj-harbor',
    name: 'Harbor 门户改版',
    owner: '苏晚',
    status: 'done',
    priority: 'medium',
    progress: 100,
    members: 5,
    tags: ['门户', '体验'],
    updatedAt: '2026-11-28T08:30:00.000Z',
    description: 'Portal 首页与设置页改版，统一信息层级与表单反馈。',
    milestones: [
      { title: '信息架构', status: 'done', dueAt: '2026-10-30' },
      { title: '视觉稿', status: 'done', dueAt: '2026-11-12' },
      { title: '上线验收', status: 'done', dueAt: '2026-11-27' }
    ]
  },
  {
    projectId: 'prj-nova',
    name: 'Nova 审计看板',
    owner: '何一诺',
    status: 'active',
    priority: 'low',
    progress: 21,
    members: 3,
    tags: ['审计', '可视化'],
    updatedAt: '2026-12-11T13:15:00.000Z',
    description: '按角色与资源维度汇总操作审计，支持导出与异常波动提示。',
    milestones: [
      { title: '指标定义', status: 'done', dueAt: '2026-12-02' },
      { title: '聚合查询', status: 'active', dueAt: '2026-12-22' },
      { title: '导出与订阅', status: 'pending', dueAt: '2027-01-15' }
    ]
  },
  {
    projectId: 'prj-ember',
    name: 'Ember 通知中心',
    owner: '罗清和',
    status: 'paused',
    priority: 'low',
    progress: 12,
    members: 2,
    tags: ['通知', '平台'],
    updatedAt: '2026-11-30T07:45:00.000Z',
    description: '统一站内信、邮件与 Webhook 的通知编排，暂停等待渠道配额评估。',
    milestones: [
      { title: '渠道调研', status: 'done', dueAt: '2026-11-18' },
      { title: '模板体系', status: 'active', dueAt: '2026-12-25' },
      { title: '渠道接入', status: 'pending', dueAt: '2027-01-20' }
    ]
  }
]
