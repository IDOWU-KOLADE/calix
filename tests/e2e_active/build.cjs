const esbuild=require('/opt/npm-tools/node_modules/esbuild'),path=require('path'),C='/home/claude/calix8';
esbuild.build({entryPoints:['/tmp/act/entry.tsx'],bundle:true,outfile:'/tmp/act/bundle.js',jsx:'automatic',loader:{'.tsx':'tsx'},define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_BUILD_ID':'"t"'},logLevel:'error',
 alias:{'lucide-react':'/tmp/act/lucide.js','next/link':'/tmp/act/link.js','@':C},nodePaths:['/opt/npm-tools/node_modules']}).then(()=>console.log('built')).catch(()=>process.exit(1));
