# @comlino/example-admin-demo

DSL-only Pactor module packaged as an installable Admin extension.

```bash
pnpm --filter @comlino/example-admin-demo pack
comlino extension install packages/demo/dist/example.admin.demo-0.1.0.tgz --target admin
comlino extension plan --target admin
comlino extension apply .plan.json
```

The app menu references `example.admin.demo:overview`.
