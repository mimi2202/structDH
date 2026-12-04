// The design open on the current page, as text the Co-designer can take over
// (side panel, "Let the Co-designer take over"). Input pages: the form as the
// page keeps it in sessionStorage. Results pages: the engine result in the
// router state (same excerpt as an attached saved design).
import { designContext } from '../../pages/codesigner/codesigner'

const LIMIT = 7000

// Elements the Co-designer has tools for (API apps/co_designer capabilities:
// beams, slabs, columns). Foundations and staircases run in the engine but
// the Co-designer has no instructions for them yet.
const INPUT_PAGES = {
  '/structural-input': { label: 'One-way / two-way slab', draft: 'structuralInputDraft', supported: true },
  '/continuous-slab': { label: 'Continuous slab', draft: 'continuousSlabInputDraft', supported: true },
  '/beam': { label: 'Simply supported beam', draft: 'beamInputDraft', part: 'ss', supported: true },
  '/continuous-beam': { label: 'Continuous beam', draft: 'beamInputDraft', part: 'cb', supported: true },
  '/column-input': { label: 'Column', draft: 'columnInputDraft', supported: true },
  '/foundation-input': { label: 'Foundation', draft: 'foundationInputDraft', supported: false },
  '/staircase-design': { label: 'Staircase', draft: 'staircaseInputDraft', supported: false },
}
const RESULT_PAGES = {
  '/slab-results': { label: 'Slab', supported: true },
  '/continuous-slab-results': { label: 'Continuous slab', supported: true },
  '/beam-results': { label: 'Beam', supported: true },
  '/continuous-beam-results': { label: 'Continuous beam', supported: true },
  '/column-results': { label: 'Column', supported: true },
  '/foundation-results': { label: 'Foundation', supported: false },
  '/staircase-results': { label: 'Staircase', supported: false },
}

const readDraft = (key) => { try { return JSON.parse(sessionStorage.getItem(key) || 'null') } catch { return null } }
const cap = (s) => (s.length > LIMIT ? `${s.slice(0, LIMIT)}…(truncated)` : s)

// -> null (no design on this page) | { label, kind: 'inputs' | 'result', supported, context, empty }
export function currentDesign(location) {
  const inp = INPUT_PAGES[location.pathname]
  if (inp) {
    let form = readDraft(inp.draft)
    if (form && inp.part) form = form[inp.part]
    return {
      label: inp.label, kind: 'inputs', supported: inp.supported, empty: !form,
      context: form ? [
        `[Current design on the page: ${inp.label}, inputs as entered (not run yet)]`,
        `Page inputs: ${cap(JSON.stringify(form))}`,
      ].join('\n') : '',
    }
  }
  const res = RESULT_PAGES[location.pathname]
  const state = location.state
  if (res && state?.designResult) {
    const status = state.designResult?.summary?.status || state.designResult?.status
    return {
      label: res.label, kind: 'result', supported: res.supported, empty: false,
      context: designContext({ name: 'Design on the page', status: typeof status === 'string' ? status : undefined, state }, res.label)
        .replace('[Attached design:', '[Current design on the page:'),
    }
  }
  return null
}

export const TAKEOVER_PROMPT = {
  inputs: 'Take over this design. Check the inputs, fix anything that would fail or is wasteful, run it and tell me what you changed and why.',
  result: 'Take over this design. Review the result, fix anything that fails or is wasteful, re-run it and tell me what you changed and why.',
}
