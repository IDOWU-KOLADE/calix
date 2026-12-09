// Runs automatically before `npm run build` (npm "prebuild" hook). Writes public/version.json so the installed app can tell
// when a newer deployment exists ("A new version is ready" banner). On Vercel the id is the git commit; locally it is "local".
const fs = require('fs');
const id = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_ID || 'local';
fs.mkdirSync('public', { recursive: true });
fs.writeFileSync('public/version.json', JSON.stringify({ id }) + '\n');
console.log('version.json written:', id.slice(0, 12));
