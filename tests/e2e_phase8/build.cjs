const esbuild=require('/opt/npm-tools/node_modules/esbuild'),path=require('path');const S=p=>path.resolve('/tmp/ui/stubs',p),C='/home/claude/calix8';
esbuild.build({entryPoints:['/tmp/ui/entry.tsx'],bundle:true,outfile:'/tmp/ui/bundle.js',jsx:'automatic',loader:{'.tsx':'tsx'},define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY':'""','process.env.NEXT_PUBLIC_BUILD_ID':'"test"'},logLevel:'error',
 alias:{'lucide-react':S('lucide.js'),'@':C},nodePaths:['/opt/npm-tools/node_modules'],
 plugins:[{name:'r',setup(b){const map={[C+'/lib/supabase.ts']:S('supabase.ts'),[C+'/components/AppProvider.tsx']:S('app.tsx'),[C+'/components/SkillsProvider.tsx']:S('skills.tsx')};
  b.onResolve({filter:/.*/},async a=>{if(a.pluginData==='x')return;const r=await b.resolve(a.path,{resolveDir:a.resolveDir,kind:a.kind,pluginData:'x'});if(r.path&&map[r.path])return{path:map[r.path]};return r;});}}]}).then(()=>console.log('built')).catch(()=>process.exit(1));
