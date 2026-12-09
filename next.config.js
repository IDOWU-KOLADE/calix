// Static export: CALIX runs entirely in the browser and talks to Supabase directly, so it deploys as plain files.
// NEXT_PUBLIC_BUILD_ID lets the app notice a newer deployment (public/version.json is written by scripts/write-version.js before the build).
const BUILD = process.env.VERCEL_GIT_COMMIT_SHA || process.env.NEXT_PUBLIC_BUILD_ID || 'local';
module.exports = { reactStrictMode: true, output: 'export', env: { NEXT_PUBLIC_BUILD_ID: BUILD } };
