// The identification rows of a floor's sheets, and its checks for the table.
import { getSettings } from "../../utils/appSettings";

export function reportOf({ id, when }, job) {
  const s = getSettings(), row = (reference, calculation) => ({ reference, calculation, output: '' })
  const who = (n, q) => (n ? `Name: ${n}${q ? `; Qualifications: ${q}` : ''}` : '')
  return [{ title: 'Identification', rows: [row('Project', job.name), row('Calculation ID', id), row('Generated', when), row('Designer', who(s.designerName, s.designerQualifications)), row('Checked by', who(s.checkedBy, s.checkerQualifications))] }]
}

// the same check with the same numbers on several panels is one line
export function grouped(checks) {
  const by = new Map()
  checks.forEach((c) => {
    const m = c.item.match(/^(.+?)(, (?:short|long)-span bars: .+|: top bars .+)$/), k = [m ? m[2] : c.item, c.required, c.provided, c.ok].join('|')
    if (!by.has(k)) by.set(k, { ...c, rest: m?.[2], names: [] })
    if (m && !by.get(k).names.includes(m[1])) by.get(k).names.push(m[1])
  })
  return [...by.values()].map((c) => (c.rest ? { ...c, item: c.names.join(', ') + c.rest } : c))
}
