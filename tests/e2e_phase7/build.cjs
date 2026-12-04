const esbuild = require('/opt/npm-tools/node_modules/esbuild');
const path = require('path');
const A = p => path.resolve('/tmp/e2e/stubs', p), C = '/home/claude/p6/calix';
const redirect = { [C + '/lib/supabase.ts']: A('supabase.ts'), [C + '/components/Shell.tsx']: A('shell.tsx'), [C + '/components/AppProvider.tsx']: A('app.tsx'), [C + '/components/SkillsProvider.tsx']: A('skills.tsx') };
esbuild.build({ entryPoints: ['/tmp/e2e/entry.tsx'], bundle: true, outfile: '/tmp/e2e/bundle.js', jsx: 'automatic', loader: { '.tsx': 'tsx' }, define: { 'process.env.NODE_ENV': '"production"' }, logLevel: 'error', nodePaths: ['/opt/npm-tools/node_modules'],
  alias: { 'lucide-react': A('lucide.js'), 'next/navigation': A('nav.ts'), '@': C },
  plugins: [{ name: 'redir', setup(b) { b.onResolve({ filter: /.*/ }, async a => { if (a.pluginData === 'x') return; const r = await b.resolve(a.path, { resolveDir: a.resolveDir, kind: a.kind, pluginData: 'x' }); if (r.path && redirect[r.path]) return { path: redirect[r.path] }; }); } }] }).then(() => console.log('built'), () => process.exit(1));
