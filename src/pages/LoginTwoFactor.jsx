// /login-2fa — second sign-in step when two-step verification is on (same step
// as the web frontend's Login2FAPage): the 6-digit authenticator code, or one
// of the recovery codes. Success -> the page that asked for sign-in, else the
// dashboard; Back -> login.
import React, { useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { FiArrowLeft, FiShield } from 'react-icons/fi'
import { useAuth } from '../contexts/AuthContext'
import { useLoading } from '../contexts/LoadingContext'
import { pendingTwoFactor, clearTwoFactor, afterSignIn } from '../utils/pendingTwoFactor'

export default function LoginTwoFactor() {
  const { verifyTwoFactor } = useAuth()
  const { triggerFirstLoginLoading } = useLoading()
  const navigate = useNavigate()
  const [pending] = useState(pendingTwoFactor)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (!pending?.token) return <Navigate to="/login" replace />

  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setError('')
    const r = await verifyTwoFactor(pending.token, code, pending.remember)
    if (r.success) {
      clearTwoFactor()
      triggerFirstLoginLoading()
      navigate(afterSignIn(pending.to), { replace: true })
    } else {
      setError(/token/i.test(r.error || '') ? 'This sign-in has expired. Go back and sign in again.' : r.error)
      setBusy(false)
    }
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center py-12 px-4" style={{ backgroundColor: 'var(--bg-primary)' }}>
      <div className="p-8 rounded-xl shadow-lg max-w-md w-full" style={{ backgroundColor: 'var(--bg-card)', border: '1px solid var(--border-color)' }}>
        <Link to="/login" onClick={clearTwoFactor} className="inline-flex items-center text-sm hover:underline mb-6" style={{ color: 'var(--accent)' }}>
          <FiArrowLeft className="mr-2" /> Back to login
        </Link>
        <div className="text-center mb-8">
          <div className="w-16 h-16 rounded-lg flex items-center justify-center mx-auto mb-4" style={{ backgroundColor: '#0A2F44' }}>
            <FiShield className="text-white text-3xl" />
          </div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>Two-step verification</h1>
          <p className="mt-2 text-sm" style={{ color: 'var(--text-secondary)' }}>
            Enter the 6-digit code from your authenticator app. If you no longer have access to the app,
            you may also enter one of your recovery codes.
          </p>
        </div>

        {error && <div className="mb-4 p-3 bg-red-100 border border-red-400 text-red-700 rounded-lg text-sm" role="alert">{error}</div>}

        <form onSubmit={submit} className="space-y-4">
          <input
            autoFocus
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            value={code}
            onChange={(e) => setCode(e.target.value.trim())}
            placeholder="123456"
            aria-label="Authentication code"
            className="w-full px-4 py-3 rounded-lg tracking-widest text-center font-mono"
            style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', color: 'var(--text-primary)' }}
          />
          <button type="submit" disabled={busy || code.length < 6}
            className="w-full text-white font-semibold py-3 px-4 rounded-lg hover:opacity-90 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            style={{ backgroundColor: '#0A2F44' }}>
            {busy ? 'Checking...' : 'Verify and sign in'}
          </button>
        </form>
      </div>
    </div>
  )
}
