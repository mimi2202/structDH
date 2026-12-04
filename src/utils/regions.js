// States / regions offered after a country is chosen (country dropdowns on
// sign-up, profile, organisations and the Community location). Nigeria: the
// 36 states and the Federal Capital Territory.
export const NIGERIA_STATES = [
  'Abia', 'Adamawa', 'Akwa Ibom', 'Anambra', 'Bauchi', 'Bayelsa', 'Benue', 'Borno',
  'Cross River', 'Delta', 'Ebonyi', 'Edo', 'Ekiti', 'Enugu', 'Federal Capital Territory (Abuja)',
  'Gombe', 'Imo', 'Jigawa', 'Kaduna', 'Kano', 'Katsina', 'Kebbi', 'Kogi', 'Kwara', 'Lagos',
  'Nasarawa', 'Niger', 'Ogun', 'Ondo', 'Osun', 'Oyo', 'Plateau', 'Rivers', 'Sokoto',
  'Taraba', 'Yobe', 'Zamfara',
]

// ISO-2 country code -> its states
export const REGIONS = { NG: NIGERIA_STATES }

export const regionsFor = (code) => REGIONS[String(code || '').toUpperCase()] || null
export const regionOptions = (code) => (regionsFor(code) || []).map((s) => ({ value: s, label: s }))
export const regionLabel = (code) => (String(code || '').toUpperCase() === 'NG' ? 'State' : 'State / region')

// Organisations keep the country as its name ("Nigeria"), not the code.
export const codeForCountryName = (name, countries) => countries.find((c) => c.label === name)?.value || ''
