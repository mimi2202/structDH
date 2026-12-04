// SDH Extensions (/agent, same path as the web frontend sdh-dev-web): desktop
// companions of Sphere Design Hub. Today: SDH Sync, which brings external
// designs (AutoCAD, Revit, ...) to the user's computer and sends saved changes
// back. The installer link is in src/config/sdhSync.js (env override); if blank,
// set the button says the download is not published yet (as the web frontend).
import React, { useState } from 'react'
import { Link } from 'react-router-dom'
import { FiDownload, FiMonitor, FiLogIn, FiFolder, FiRefreshCw, FiExternalLink, FiCheck } from 'react-icons/fi'
import { SDH_SYNC_DOWNLOAD_URL } from '../../config/sdhSync'
import AccountLayout from '../../components/layout/AccountLayout'
import { Panel, Btn, Notice } from '../org/orgUi'

const DOWNLOAD_URL = SDH_SYNC_DOWNLOAD_URL

const REQUIREMENTS = [
  'Windows 10 64-bit or later',
  '4 GB RAM minimum',
  '500 MB available storage',
  '64-bit processor',
  'Internet connection',
]

const STEPS = [
  { icon: FiDownload, title: 'Install SDH Sync', text: 'Download the Windows installer above and run it. Python is not needed.' },
  { icon: FiLogIn, title: 'Sign in', text: 'Use the same email or username and password as this site, and leave SDH Sync running.' },
  { icon: FiMonitor, title: 'Open a design', text: 'On External Design (or the External tools tab), press Open in SDH Sync. It picks the design up within a minute, or at once with Fetch.' },
  { icon: FiFolder, title: 'Work locally', text: 'The files are placed in a folder SDH Sync manages on your computer. Open them in your design application.' },
  { icon: FiRefreshCw, title: 'Synced back', text: 'When you save, SDH Sync sends the changed files back to the design, for your project to see.' },
]

export default function ExtensionsPage() {
  const [soon, setSoon] = useState(false)
  return (
    <AccountLayout title="SDH Extensions" subtitle="Desktop companions of Sphere Design Hub">
      <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-8" data-extensions-page>
        <p className="max-w-3xl text-sm leading-relaxed text-[#475569] dark:text-[#94a3b8]">
          Extend Sphere Design Hub with desktop integrations and companion tools. More extensions will become available over time.
        </p>

        <Panel index="01" title="SDH Sync" bodyClass="">
          <div className="grid grid-cols-1 gap-6 p-5 md:grid-cols-[1fr_260px]">
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[#334155] dark:text-[#cbd5e1]">
                SDH Sync securely connects Sphere Design Hub with external engineering software (AutoCAD, Revit, Tekla, ETABS, SAP2000).
                It pulls design workspaces from SDH to your computer and synchronises your local changes back to your projects.
              </p>
              <div>
                {DOWNLOAD_URL ? (
                  <a href={DOWNLOAD_URL} download rel="noopener noreferrer" data-sync-download>
                    <Btn variant="primary"><FiDownload /> Download for Windows</Btn>
                  </a>
                ) : (
                  <Btn variant="primary" onClick={() => setSoon(true)} data-sync-download><FiDownload /> Download for Windows</Btn>
                )}
                <p className="mt-1.5 text-xs text-[#64748b] dark:text-[#94a3b8]">Windows 10 64-bit or later</p>
              </div>
              {soon && <Notice tone="info">SDH Sync will be available for download soon.</Notice>}
              <p className="text-xs leading-relaxed text-[#64748b] dark:text-[#94a3b8]">
                SDH Sync does not require Python to be installed. Compatible external engineering software must be installed separately.
              </p>
            </div>
            <div className="rounded-lg border border-[#e2e8f0] p-4 dark:border-[#334155]">
              <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#64748b] dark:text-[#94a3b8]">System requirements</h3>
              <ul className="mt-2 space-y-1.5">
                {REQUIREMENTS.map((r) => (
                  <li key={r} className="flex items-start gap-2 text-sm text-[#334155] dark:text-[#cbd5e1]">
                    <FiCheck className="mt-0.5 flex-shrink-0 text-[#0A2F44] dark:text-[#66a4c2]" /> {r}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Panel>

        <Panel index="02" title="How SDH Sync works" bodyClass=""
          actions={<Link to="/external-design"><Btn size="sm"><FiExternalLink /> External Design</Btn></Link>}>
          <ol className="divide-y divide-[#e2e8f0] dark:divide-[#334155]">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex gap-3 px-5 py-4">
                <span className="font-mono text-xs text-[#0A2F44] dark:text-[#66a4c2]">0{i + 1}</span>
                <div>
                  <p className="flex items-center gap-1.5 text-sm font-medium text-[#0F172A] dark:text-white"><s.icon /> {s.title}</p>
                  <p className="mt-0.5 text-sm text-[#64748b] dark:text-[#94a3b8]">{s.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </Panel>

        <p className="text-sm text-[#64748b] dark:text-[#94a3b8]">
          Additional desktop extensions for other operating systems and engineering software will become available as they are developed.
        </p>
      </div>
    </AccountLayout>
  )
}
