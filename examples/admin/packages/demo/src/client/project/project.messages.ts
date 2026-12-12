/** Pactor module i18n table. Page metadata titles stay literals; props can use $i18n. */
export const demoProjectMessages = {
  'zh-CN': {
    'example.admin.demo.page.overview': '演示首页',
    'example.admin.demo.page.projects': '示例项目',
    'example.admin.demo.page.projectDetail': '项目详情',
    'example.admin.demo.page.tenants': '运营租户',

    'example.admin.demo.overview.title': 'Admin Demo',
    'example.admin.demo.overview.description':
      '一个完整的扩展切片：DSL 页面、自定义客户端组件、mock 后端接口都在 example.admin.demo 内。',
    'example.admin.demo.overview.openProjects': '打开示例项目',
    'example.admin.demo.overview.capabilitiesTitle': '这个扩展提供了什么',
    'example.admin.demo.overview.continueTitle': '继续浏览',
    'example.admin.demo.overview.projects': '示例项目',
    'example.admin.demo.overview.tenants': '运营租户',
    'example.admin.demo.overview.users': '用户账号',
    'example.admin.demo.overview.audit': '操作审计',

    'example.admin.demo.projects.title': '示例项目',
    'example.admin.demo.projects.description':
      '卡片由自定义组件 DemoProjectBoard 渲染；列表接口返回内存 mock 数据，不需要数据库。',
    'example.admin.demo.projects.refresh': '刷新',
    'example.admin.demo.projects.status': '状态',
    'example.admin.demo.projects.allStatuses': '全部',
    'example.admin.demo.projects.keyword': '关键字',
    'example.admin.demo.projects.keywordPlaceholder': '项目名称 / 负责人 / 标签',
    'example.admin.demo.projects.search': '查询',

    'example.admin.demo.detail.title': '项目详情',
    'example.admin.demo.detail.description':
      '详情接口的路径参数来自当前路由；页面与接口各自校验资源授权。',
    'example.admin.demo.detail.back': '返回项目列表',

    'example.admin.demo.tenants.title': '运营租户',
    'example.admin.demo.tenants.description':
      '通过 Admin operations API 读取跨租户数据；页面授权和 API 授权独立校验。',
    'example.admin.demo.tenants.refresh': '刷新',
    'example.admin.demo.tenants.empty': '暂无租户',

    'example.admin.demo.project.summary.total': '全部项目',
    'example.admin.demo.project.summary.active': '进行中',
    'example.admin.demo.project.summary.paused': '已暂停',
    'example.admin.demo.project.summary.done': '已完成',
    'example.admin.demo.project.owner': '负责人：',
    'example.admin.demo.project.priority': '优先级：',
    'example.admin.demo.project.members': '成员：',
    'example.admin.demo.project.updated': '更新于',
    'example.admin.demo.project.progress': '进度',
    'example.admin.demo.project.loading': '正在加载项目…',
    'example.admin.demo.project.empty': '没有匹配的项目，调整筛选条件后再试。',
    'example.admin.demo.project.status.active': '进行中',
    'example.admin.demo.project.status.paused': '已暂停',
    'example.admin.demo.project.status.done': '已完成',
    'example.admin.demo.project.priority.high': '高',
    'example.admin.demo.project.priority.medium': '中',
    'example.admin.demo.project.priority.low': '低',

    'example.admin.demo.project.detail.loading': '正在加载项目详情…',
    'example.admin.demo.project.detail.missing': '未找到该项目。',
    'example.admin.demo.project.detail.owner': '负责人',
    'example.admin.demo.project.detail.priority': '优先级',
    'example.admin.demo.project.detail.members': '成员',
    'example.admin.demo.project.detail.updated': '最近更新',
    'example.admin.demo.project.detail.progress': '整体进度',
    'example.admin.demo.milestone.done': '已完成',
    'example.admin.demo.milestone.active': '进行中',
    'example.admin.demo.milestone.pending': '未开始',
    'example.admin.demo.milestone.due': '截止'
  },
  'en-US': {
    'example.admin.demo.page.overview': 'Demo home',
    'example.admin.demo.page.projects': 'Demo projects',
    'example.admin.demo.page.projectDetail': 'Project detail',
    'example.admin.demo.page.tenants': 'Operations tenants',

    'example.admin.demo.overview.title': 'Admin Demo',
    'example.admin.demo.overview.description':
      'One extension slice: DSL pages, custom client components and mock APIs all live in example.admin.demo.',
    'example.admin.demo.overview.openProjects': 'Open demo projects',
    'example.admin.demo.overview.capabilitiesTitle': 'What this extension provides',
    'example.admin.demo.overview.continueTitle': 'Continue',
    'example.admin.demo.overview.projects': 'Demo projects',
    'example.admin.demo.overview.tenants': 'Operations tenants',
    'example.admin.demo.overview.users': 'User accounts',
    'example.admin.demo.overview.audit': 'Audit log',

    'example.admin.demo.projects.title': 'Demo projects',
    'example.admin.demo.projects.description':
      'Cards are rendered by the custom DemoProjectBoard component; the list API returns in-memory mock data.',
    'example.admin.demo.projects.refresh': 'Refresh',
    'example.admin.demo.projects.status': 'Status',
    'example.admin.demo.projects.allStatuses': 'All',
    'example.admin.demo.projects.keyword': 'Keyword',
    'example.admin.demo.projects.keywordPlaceholder': 'Name / owner / tag',
    'example.admin.demo.projects.search': 'Search',

    'example.admin.demo.detail.title': 'Project detail',
    'example.admin.demo.detail.description':
      'The detail path parameter comes from the current route; page and API authorize independently.',
    'example.admin.demo.detail.back': 'Back to projects',

    'example.admin.demo.tenants.title': 'Operations tenants',
    'example.admin.demo.tenants.description':
      'Reads cross-tenant data through the Admin operations API; page and API authorize independently.',
    'example.admin.demo.tenants.refresh': 'Refresh',
    'example.admin.demo.tenants.empty': 'No tenants',

    'example.admin.demo.project.summary.total': 'All projects',
    'example.admin.demo.project.summary.active': 'Active',
    'example.admin.demo.project.summary.paused': 'Paused',
    'example.admin.demo.project.summary.done': 'Done',
    'example.admin.demo.project.owner': 'Owner: ',
    'example.admin.demo.project.priority': 'Priority: ',
    'example.admin.demo.project.members': 'Members: ',
    'example.admin.demo.project.updated': 'Updated',
    'example.admin.demo.project.progress': 'Progress',
    'example.admin.demo.project.loading': 'Loading projects…',
    'example.admin.demo.project.empty': 'No matching projects. Adjust the filters and try again.',
    'example.admin.demo.project.status.active': 'Active',
    'example.admin.demo.project.status.paused': 'Paused',
    'example.admin.demo.project.status.done': 'Done',
    'example.admin.demo.project.priority.high': 'High',
    'example.admin.demo.project.priority.medium': 'Medium',
    'example.admin.demo.project.priority.low': 'Low',

    'example.admin.demo.project.detail.loading': 'Loading project detail…',
    'example.admin.demo.project.detail.missing': 'Project not found.',
    'example.admin.demo.project.detail.owner': 'Owner',
    'example.admin.demo.project.detail.priority': 'Priority',
    'example.admin.demo.project.detail.members': 'Members',
    'example.admin.demo.project.detail.updated': 'Last updated',
    'example.admin.demo.project.detail.progress': 'Overall progress',
    'example.admin.demo.milestone.done': 'Done',
    'example.admin.demo.milestone.active': 'In progress',
    'example.admin.demo.milestone.pending': 'Not started',
    'example.admin.demo.milestone.due': 'Due'
  }
}
