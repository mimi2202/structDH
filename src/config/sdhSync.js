// SDH Sync Windows installer: the file the web frontend (sdh-dev-web
// src/pages/agent/AgentPage.jsx) links to, on the operator's Supabase storage.
// VITE_SDH_SYNC_DOWNLOAD_URL overrides it (e.g. for a new version).
export const SDH_SYNC_DOWNLOAD_URL = import.meta.env.VITE_SDH_SYNC_DOWNLOAD_URL
  || 'https://tgzngffahbhsqgzttiuy.supabase.co/storage/v1/object/public/extensions/windows/SDH-Sync-WINDOWS-setup-v1.0.exe'
