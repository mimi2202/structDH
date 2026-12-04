// Community location helpers: the country list (names from the browser's own
// Intl data, no external service), how a place is written, and the words for
// how close a post or person is to the viewer (closeness from the API:
// local / region / country / world, see API apps/community/network.py).

import { regionsFor } from '../../utils/regions'

const CODES = ('AF AX AL DZ AS AD AO AI AQ AG AR AM AW AU AT AZ BS BH BD BB BY BE BZ BJ BM BT BO BQ BA BW BV BR IO BN BG BF BI CV KH CM CA KY CF TD CL CN CX CC CO KM CG CD CK CR CI HR CU CW CY CZ DK DJ DM DO EC EG SV GQ ER EE SZ ET FK FO FJ FI FR GF PF TF GA GM GE DE GH GI GR GL GD GP GU GT GG GN GW GY HT HM VA HN HK HU IS IN ID IR IQ IE IM IL IT JM JP JE JO KZ KE KI KP KR KW KG LA LV LB LS LR LY LI LT LU MO MG MW MY MV ML MT MH MQ MR MU YT MX FM MD MC MN ME MS MA MZ MM NA NR NP NL NC NZ NI NE NG NU NF MK MP NO OM PK PW PS PA PG PY PE PH PN PL PT PR QA RE RO RU RW BL SH KN LC MF PM VC WS SM ST SA SN RS SC SL SG SX SK SI SB SO ZA GS SS ES LK SD SR SJ SE CH SY TW TJ TZ TH TL TG TK TO TT TN TR TM TC TV UG UA AE GB US UM UY UZ VU VE VN VG VI WF EH YE ZM ZW').split(' ')

let names = null
export function countryName(code) {
  if (!code) return ''
  try {
    names = names || new Intl.DisplayNames(['en'], { type: 'region' })
    return names.of(code) || code
  } catch { return code }
}

export const COUNTRIES = CODES.map((code) => ({ value: code, label: countryName(code) }))
  .sort((a, b) => a.label.localeCompare(b.label))

// "City, State, Country" (the state only where the country has a list, e.g. Nigeria)
export const placeLabel = (city, code, region = '') => [city, region && region !== city ? region : '', countryName(code)].filter(Boolean).join(', ')

// The community profile keeps no separate state field: it is part of the saved
// location text ("Ikeja, Lagos, Nigeria"); read it back from there.
export function regionFromLocation(location, code) {
  const list = regionsFor(code)
  if (!list || !location) return ''
  const parts = String(location).split(',').map((x) => x.trim().toLowerCase())
  return list.find((s) => parts.includes(s.toLowerCase()) || (s.startsWith('Federal Capital') && parts.includes('abuja'))) || ''
}

// "Near you", "In your area", ...: shown on posts and people
export const CLOSENESS = {
  local: { label: 'Near you', cls: 'text-emerald-700 dark:text-emerald-400' },
  region: { label: 'In your area', cls: 'text-emerald-700 dark:text-emerald-400' },
  country: { label: 'In your country', cls: 'text-[#0A2F44] dark:text-[#66a4c2]' },
  world: null,
}

// "6.5° N, 3.4° E"
export const coordLabel = (lat, lng) => `${Math.abs(lat).toFixed(1)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lng).toFixed(1)}° ${lng < 0 ? 'W' : 'E'}`

export const distanceLabel = (km) => (km == null ? '' : km < 15 ? 'under 15 km away' : `about ${km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10} km away`)

// The browser's position, rounded to 0.1 deg (about 10 km) before anything
// is kept. Resolves to { latitude, longitude } or rejects with a message.
export function currentPosition({ fresh = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This browser cannot share its location.')); return }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ latitude: Math.round(p.coords.latitude * 10) / 10, longitude: Math.round(p.coords.longitude * 10) / 10 }),
      (e) => reject(new Error(e.code === 1 ? 'Location permission was refused. You can still type your city.' : 'Your location could not be found.')),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: fresh ? 0 : 3600000 },
    )
  })
}
