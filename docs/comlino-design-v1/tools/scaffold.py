#!/usr/bin/env python3
"""Create an implementation seed. Does not install packages or claim runtime exists."""
import argparse, json, re, shutil
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
p=argparse.ArgumentParser(description=__doc__)
p.add_argument('kind',choices=['framework','app','extension']); p.add_argument('name'); p.add_argument('--output',type=Path,default=Path.cwd()); a=p.parse_args()
if not re.fullmatch(r'[a-z][a-z0-9-]{0,62}',a.name): p.error('name must be kebab-case')
d=a.output.resolve()/a.name
if d.exists(): p.error(f'destination exists: {d}')
def write(path,text):
 f=d/path; f.parent.mkdir(parents=True,exist_ok=True); f.write_text(text,encoding='utf-8')
def copy(src,dst): write(dst,(ROOT/src).read_text(encoding='utf-8'))
def pkg(path,name): write(path,json.dumps({'name':name,'version':'0.1.0','private':True,'type':'module'},indent=2)+'\n')
write('.gitignore','node_modules/\ndist/\n.env\ndata/\nlogs/\nextensions/\n*.db*\n');pkg('package.json',a.name)
write('README.md',f'# {a.name}\n\nComlino {a.kind} implementation seed. No installed framework/runtime. Implement per design docs and G0 version lock before adding runtime commands.\n')
if a.kind=='framework':
 write('pnpm-workspace.yaml',"packages:\n  - 'packages/*'\n  - 'examples/*'\n")
 for name in ['base','core','service','console','admin','portal','web','extensions','ui-shared','ui-console','ui-admin','ui-portal','cli']:
  pkg(f'packages/{name}/package.json',f'@comlino/{name}');write(f'packages/{name}/src/index.ts','// Implementation pending; see design specification.\nexport {};\n')
 copy('reference/extension-contract.ts','packages/base/src/design-contract.ts')
 for f in (ROOT/'schemas').glob('*.json'): copy('schemas/'+f.name,'schemas/'+f.name)
 for f in (ROOT/'docs').glob('*.md'): copy('docs/'+f.name,'docs/'+f.name)
 write('tsconfig.base.json',json.dumps({'compilerOptions':{'target':'ES2022','module':'NodeNext','moduleResolution':'NodeNext','strict':True,'declaration':True,'noUncheckedIndexedAccess':True}},indent=2)+'\n')
else:
 prefix='modules/customer/' if a.kind=='app' else ''
 for src,dst in [('reference/extension.yaml','extension.yaml'),('reference/example/customer.design.ts','src/customer.design.ts'),('reference/extension-contract.ts','extension-contract.ts'),('reference/example/home.page.yaml','module/yaml/pages/home.page.yaml')]: copy(src,prefix+dst)
 write(prefix+'module/yaml/pages/home.page.yaml',(ROOT/'reference/example/home.page.yaml').read_text().replace('example-home','crm.customer-home').replace('Comlino Example','CRM Customer'))
 # skeleton uses design fixture; published Manifest paths refer to eventual build artifacts
 if a.kind=='app':
  write('pnpm-workspace.yaml',"packages:\n  - 'apps/*'\n  - 'modules/*'\n")
  pkg('modules/customer/package.json','@example/customer')
  copy('reference/extensions.yaml','config/extensions.yaml');copy('reference/extensions.lock.example.yaml','config/extensions.lock.yaml')
  for realm in ['admin','portal']:
   base=f'apps/{realm}/';pkg(base+'package.json',f'@example/{realm}')
   write(base+'src/server/main.ts',"// Implement using the Comlino preset after G0/G1.\nthrow new Error('Comlino runtime not implemented yet');\n")
   copy('reference/example/main.tsx',base+'src/web/main.tsx');copy('reference/example/home.page.yaml',base+'src/server/yaml/pages/home.page.yaml')
   write(base+'index.html','<!doctype html><html><head><meta charset="utf-8"><title>Example</title></head><body><div id="root"></div><script type="module" src="/src/web/main.tsx"></script></body></html>\n')
   for f in (ROOT/'reference/config').glob('*.yaml'):
    text=f.read_text();
    if realm=='admin': text=text.replace('realm: portal','realm: admin').replace('port: 8082','port: 8081').replace('PORTAL_AUTH_KEY','ADMIN_AUTH_KEY').replace('@comlino/ui-portal','@comlino/ui-admin')
    write(base+'config/'+f.name,text)
  write('database/README.md','Run one migration plan for both apps. See docs/08 and docs/17.\n');write('tests/README.md','Implement AC01-AC12 from docs/18.\n')
  write('.env.example','APP_DATA_DIR=/absolute/path/to/shared/data\nCOMLINO_MASTER_KEY=\nADMIN_AUTH_KEY=\nPORTAL_AUTH_KEY=\nDB_HOST=localhost\nDB_NAME=comlino\nDB_USER=\nDB_PASSWORD=\n')
 write(prefix+'config/schema.json','{"type":"object","additionalProperties":false}\n');write(prefix+'config/defaults.yaml','{}\n')
 for driver in ['sqlite','mysql','postgresql']: write(prefix+f'migrations/{driver}/README.md','Generate and review dialect-specific migrations; use matching logical IDs.\n')
print(d)
