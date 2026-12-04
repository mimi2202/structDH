// Professions offered on the profile and in onboarding (stored as `profession`).
export const PROFESSIONS = [
  { value: 'structural_engineer', label: 'Structural Engineer' },
  { value: 'civil_engineer', label: 'Civil Engineer' },
  { value: 'architect', label: 'Architect' },
  { value: 'project_manager', label: 'Project Manager' },
  { value: 'quantity_surveyor', label: 'Quantity Surveyor' },
  { value: 'analyst', label: 'Analyst' },
  { value: 'contractor', label: 'Contractor' },
  { value: 'student', label: 'Student' },
  { value: 'other', label: 'Other' },
]

export const professionLabel = (v) => PROFESSIONS.find((p) => p.value === v)?.label || ''
