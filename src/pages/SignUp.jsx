import React, { useState, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { yupResolver } from '@hookform/resolvers/yup'
import {
  FiArrowLeft,
  FiMail,
  FiLock,
  FiSun,
  FiMoon,
  FiEye,
  FiEyeOff,
  FiCheckCircle,
  FiAlertCircle,
  FiAtSign,
  FiGlobe,
} from 'react-icons/fi'
import { FcGoogle } from 'react-icons/fc'
import { useTheme } from '../contexts/ThemeContext'
import { useAuth } from '../contexts/AuthContext'
import { registerSchema } from '../utils/validation'
import { startTwoFactor } from '../utils/pendingTwoFactor'
import Dropdown from '../components/Dropdown'
import { COUNTRIES } from './community/location'
import { regionsFor, regionOptions, regionLabel } from '../utils/regions'

// The web frontend's register form: email, username, country, password.
// Name, profession and the rest are added later on the Profile page.
const SignUp = () => {
  const { isDarkMode, toggleDarkMode } = useTheme()
  const { register: registerUser, loginWithGoogle } = useAuth()
  const navigate = useNavigate()
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [serverError, setServerError] = useState('')
  const [country, setCountry] = useState('')
  const [region, setRegion] = useState('')
  const [googleWaiting, setGoogleWaiting] = useState(false)
  const googleCancelled = useRef(false)
  const cancelGoogle = () => { googleCancelled.current = true }

  const {
    register,
    handleSubmit,
    formState: { errors },
    setValue,
    trigger,
    setError,
  } = useForm({
    resolver: yupResolver(registerSchema),
    defaultValues: {
      country: '',
      state: '',
      termsAccepted: false,
    },
  })

  const handleCountryChange = (value) => {
    setCountry(value)
    setValue('country', value)
    trigger('country')
    if (!regionsFor(value)?.includes(region)) { setRegion(''); setValue('state', '') }
  }
  const handleRegionChange = (value) => {
    setRegion(value)
    setValue('state', value)
    trigger('state')
  }

  const onSubmit = async (data) => {
    setIsSubmitting(true)
    setServerError('')

    const { confirmPassword: _confirm, termsAccepted: _terms, ...userData } = data

    const result = await registerUser(userData)

    if (result.success) {
      // the server emailed a 6-digit code; the account works once verified
      navigate('/verify-email', { state: { email: result.verify, sent: true } })
    } else {
      // show the server's per-field messages under the fields
      for (const [field, message] of Object.entries(result.fields || {})) {
        if (['email', 'username', 'password', 'country'].includes(field)) setError(field, { message })
      }
      setServerError(result.error || 'Registration failed. Please try again.')
      setIsSubmitting(false)
    }
  }

  // Google creates the account on first use (email already verified by Google).
  const handleGoogleLogin = async () => {
    setServerError('')
    googleCancelled.current = false
    setGoogleWaiting(true)
    const result = await loginWithGoogle(true, () => googleCancelled.current)
    setGoogleWaiting(false)
    if (result.success) navigate('/dashboard', { replace: true })
    else if (result.twoFactor) startTwoFactor(navigate, result.twoFactor, true)
    else if (!result.cancelled) setServerError(result.error)
  }

  return (
    <div
      className="min-h-screen w-full flex items-center justify-center py-12 px-4 sm:px-6 lg:px-8 transition-colors duration-300"
      style={{ backgroundColor: 'var(--bg-primary)' }}
    >
      {/* Dark mode toggle */}
      <button
        onClick={toggleDarkMode}
        className="absolute top-4 right-4 p-3 rounded-lg shadow-lg hover:shadow-xl transition-all z-10 cursor-pointer"
        style={{
          backgroundColor: 'var(--bg-card)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-color)',
        }}
        aria-label="Toggle theme"
      >
        {isDarkMode ? (
          <FiSun className="text-2xl" style={{ color: 'var(--text-primary)' }} />
        ) : (
          <FiMoon className="text-2xl" style={{ color: '#0A2F44' }} />
        )}
      </button>

      {/* Sign Up Card */}
      <div
        className="p-8 rounded-xl shadow-lg max-w-md w-full transition-colors duration-300"
        style={{
          backgroundColor: 'var(--bg-card)',
          border: `1px solid var(--border-color)`,
        }}
      >
        {/* Back to login link */}
        <Link
          to="/login"
          className="inline-flex items-center text-sm hover:underline mb-6 transition-colors duration-300"
          style={{ color: 'var(--accent)' }}
        >
          <FiArrowLeft className="mr-2" /> Back to login
        </Link>

        {/* Logo */}
        <div className="text-center mb-8">
          <div
            className="w-16 h-16 rounded-lg flex items-center justify-center mx-auto mb-4 transition-colors duration-300"
            style={{ backgroundColor: '#0A2F44' }}
          >
            <span className="text-white text-2xl font-bold">SDH</span>
          </div>
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text-primary)' }}>
            Create your account
          </h1>
          <p className="mt-2" style={{ color: 'var(--text-secondary)' }}>
            Join Sphere Design Hub
          </p>
        </div>

        {/* Personal Organization Info Banner - FIXED: Only text color changed */}
        <div
          className="mb-6 rounded-lg p-3 flex items-start space-x-2"
          style={{
            backgroundColor: 'var(--info-bg)',
            border: '1px solid var(--info-border)',
          }}
        >
          <FiCheckCircle className="mt-0.5 flex-shrink-0" style={{ color: 'var(--accent)' }} />
          <p className="text-xs dark:text-[#cce1eb]">
            A personal organization will be created automatically for you. You can create or join
            other organizations later.
          </p>
        </div>

        {/* Server error message */}
        {serverError && (
          <div
            className="mb-4 p-3 rounded-lg flex items-start space-x-2"
            style={{
              backgroundColor: 'var(--error-bg)',
              border: '1px solid var(--error-border)',
              color: 'var(--error-text)',
            }}
          >
            <FiAlertCircle className="mt-0.5 flex-shrink-0" />
            <span className="text-sm">{serverError}</span>
          </div>
        )}

        {/* Sign up form */}
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          {/* Email Field */}
          <div className="relative">
            <FiMail
              className="absolute left-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="email"
              {...register('email')}
              placeholder="Email address"
              className="w-full pl-10 pr-4 py-3 rounded-lg transition-colors duration-300"
              style={{
                backgroundColor: 'var(--bg-primary)',
                border: `1px solid ${errors.email ? '#ef4444' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
              }}
            />
          </div>
          {errors.email && <p className="text-sm text-red-500 mt-1">{errors.email.message}</p>}

          {/* Username Field (public name in the Community) */}
          <div className="relative">
            <FiAtSign
              className="absolute left-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type="text"
              autoComplete="username"
              {...register('username')}
              placeholder="Username (shown in the Community)"
              aria-label="Username"
              className="w-full pl-10 pr-4 py-3 rounded-lg transition-colors duration-300"
              style={{
                backgroundColor: 'var(--bg-primary)',
                border: `1px solid ${errors.username ? '#ef4444' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
              }}
            />
          </div>
          {errors.username && <p className="text-sm text-red-500 mt-1">{errors.username.message}</p>}

          {/* Country Field */}
          <div className="relative" data-country>
            <FiGlobe className="absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" style={{ color: 'var(--text-muted)' }} />
            <Dropdown value={country} onChange={handleCountryChange} options={COUNTRIES} placeholder="Country" className="pl-10! py-3! text-base!" />
            <input type="hidden" {...register('country')} value={country} />
          </div>
          {errors.country && <p className="text-sm text-red-500 mt-1">{errors.country.message}</p>}
          {regionsFor(country) && (
            <div data-state>
              <Dropdown value={region} onChange={handleRegionChange} options={regionOptions(country)} placeholder={regionLabel(country)} className="py-3! text-base!" />
              <input type="hidden" {...register('state')} value={region} />
              {errors.state && <p className="text-sm text-red-500 mt-1">{errors.state.message}</p>}
            </div>
          )}

          {/* Password Field */}
          <div className="relative">
            <FiLock
              className="absolute left-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type={showPassword ? 'text' : 'password'}
              {...register('password')}
              placeholder="Password"
              className="w-full pl-10 pr-12 py-3 rounded-lg transition-colors duration-300"
              style={{
                backgroundColor: 'var(--bg-primary)',
                border: `1px solid ${errors.password ? '#ef4444' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            >
              {showPassword ? <FiEyeOff /> : <FiEye />}
            </button>
          </div>
          {errors.password && (
            <p className="text-sm text-red-500 mt-1">{errors.password.message}</p>
          )}

          {/* Confirm Password Field */}
          <div className="relative">
            <FiLock
              className="absolute left-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              {...register('confirmPassword')}
              placeholder="Confirm password"
              className="w-full pl-10 pr-12 py-3 rounded-lg transition-colors duration-300"
              style={{
                backgroundColor: 'var(--bg-primary)',
                border: `1px solid ${errors.confirmPassword ? '#ef4444' : 'var(--border-color)'}`,
                color: 'var(--text-primary)',
              }}
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute right-3 top-1/2 transform -translate-y-1/2"
              style={{ color: 'var(--text-muted)' }}
            >
              {showConfirmPassword ? <FiEyeOff /> : <FiEye />}
            </button>
          </div>
          {errors.confirmPassword && (
            <p className="text-sm text-red-500 mt-1">{errors.confirmPassword.message}</p>
          )}

          {/* Terms of Service and Privacy Policy (public pages, open in a new tab) */}
          <label className="flex items-start gap-2 text-sm" style={{ color: 'var(--text-secondary)' }} data-terms>
            <input type="checkbox" {...register('termsAccepted')} className="mt-0.5 h-4 w-4 rounded" style={{ accentColor: '#0A2F44' }} />
            <span>
              I agree to the{' '}
              <a href="/terms" target="_blank" rel="noopener noreferrer" className="font-medium underline" style={{ color: 'var(--accent, #0A2F44)' }}>Terms of Service</a>
              {' '}and the{' '}
              <a href="/privacy" target="_blank" rel="noopener noreferrer" className="font-medium underline" style={{ color: 'var(--accent, #0A2F44)' }}>Privacy Policy</a>
            </span>
          </label>
          {errors.termsAccepted && (
            <p className="text-sm text-red-500 mt-1">{errors.termsAccepted.message}</p>
          )}

          {/* Create Account Button */}
          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full text-white cursor-pointer font-semibold py-3 px-4 rounded-lg transition-colors duration-300 hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed"
            style={{ backgroundColor: '#0A2F44' }}
          >
            {isSubmitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        {/* OAuth Section */}
        <div className="mt-6">
          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div
                className="w-full border-t transition-colors duration-300"
                style={{ borderColor: 'var(--border-color)' }}
              ></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span
                className="px-2 transition-colors duration-300"
                style={{
                  backgroundColor: 'var(--bg-card)',
                  color: 'var(--text-muted)',
                }}
              >
                Or sign up with
              </span>
            </div>
          </div>

          <div className="mt-6">
            {googleWaiting ? (
              <div className="flex items-center justify-between rounded-lg px-4 py-3 text-sm"
                style={{ backgroundColor: 'var(--bg-primary)', border: '1px solid var(--border-color)', color: 'var(--text-secondary)' }}>
                <span role="status">Waiting for Google… finish in the pop-up window.</span>
                <button type="button" onClick={cancelGoogle} className="font-medium hover:underline" style={{ color: 'var(--accent)' }}>Cancel</button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleGoogleLogin}
                className="flex w-full items-center justify-center space-x-2 py-3 px-4 rounded-lg transition-colors duration-300 hover:opacity-80 cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-primary)',
                  border: `1px solid var(--border-color)`,
                  color: 'var(--text-secondary)',
                }}
              >
                <FcGoogle className="text-xl" />
                <span>Continue with Google</span>
              </button>
            )}
          </div>
          <p className="mt-3 text-center text-xs" style={{ color: 'var(--text-secondary)' }}>
            By continuing with Google you agree to the{' '}
            <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline">Terms of Service</a> and the{' '}
            <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline">Privacy Policy</a>.
          </p>
        </div>

        {/* Sign in link */}
        <div className="text-center mt-6">
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Already have an account?{' '}
            <Link
              to="/login"
              className="font-medium hover:underline transition-all duration-200"
              style={{ color: 'var(--accent)' }}
            >
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default SignUp
