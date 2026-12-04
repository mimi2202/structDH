// Country (stored by name, as organisations always have) and, for a country
// with a list of states (Nigeria), the state. Used by OrgCreate / OrgSettings.
import React from 'react'
import Dropdown from '../../components/Dropdown'
import { COUNTRIES } from '../community/location'
import { regionsFor, regionOptions, regionLabel, codeForCountryName } from '../../utils/regions'
import { Field } from './orgUi'

const NAMES = COUNTRIES.map((c) => ({ value: c.label, label: c.label }))

export default function CountryStateFields({ country, state, onChange, disabled = false }) {
  const code = codeForCountryName(country, COUNTRIES)
  // a country typed before this was a dropdown stays selectable
  const options = country && !code ? [{ value: country, label: country }, ...NAMES] : NAMES
  const pickCountry = (v) => {
    const c = codeForCountryName(v, COUNTRIES)
    onChange({ country: v, state: regionsFor(c)?.includes(state) ? state : '' })
  }
  return (
    <>
      <Field label="Country">
        <div data-org-country><Dropdown value={country} onChange={pickCountry} options={options} placeholder="Choose a country" disabled={disabled} /></div>
      </Field>
      {regionsFor(code) && (
        <Field label={regionLabel(code)}>
          <div data-org-state><Dropdown value={state} onChange={(v) => onChange({ country, state: v })} options={regionOptions(code)} placeholder={`Choose a ${regionLabel(code).toLowerCase()}`} disabled={disabled} /></div>
        </Field>
      )}
    </>
  )
}
