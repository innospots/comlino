# 研发脚手架（立即可用的目录生成器）

Python 3 标准库，无需安装 Comlino。由本设计包根目录执行：

```bash
python3 tools/scaffold.py framework comlino --output ./generated
python3 tools/scaffold.py app enterprise-demo --output ./generated
python3 tools/scaffold.py extension customer-extension --output ./generated
```

`framework` 生成粗粒度 package、Base 契约草案、Schema 与文档；`app` 生成 Admin/Portal 同服务源码分区、多环境配置、最小 Pactor YAML、CRM 扩展示例与锁文件；`extension` 生成独立扩展目录。生成器不会联网、不执行安装、不覆盖已有目录。源代码中的 @comlino API 是拟定接口，框架尚未实现，因此生成应用不能直接 pnpm dev；main.ts 明确失败而非伪装成功。Pactor Module descriptor、真实依赖版本和正式 CLI 在 G0-G7 实现。`reference/extension.yaml` 指向最终构建目录，不要求源码模板已经包含 dist。正式脚手架必须补足真实 package dependencies、构建与运行脚本、seed、测试及 Pactor Module 元数据。CLI 目标命令见 docs/16。
