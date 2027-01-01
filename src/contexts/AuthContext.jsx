import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import { pullPrefs, clearLocalPrefs } from '../utils/userPrefs';
import { authApi, communityApi, setTokens, clearTokens, getTokens, tokenUserId, SESSION_EXPIRED } from '../services/accountsApi';

// Sign-in goes to the accounts server (Django, services/accountsApi.js): real
// passwords, email verification, 2FA, JWT. Profile details the server does not
// hold (name, photo, profession, ...) and the user id that this browser's
// projects and design activity hang off are still kept here, one record per
// email in `local_users`: an account that existed in this browser before the
// server keeps its old id, so its local projects stay with it.
const USERS_KEY = 'local_users';
const readUsers = () => {
  try { const v = JSON.parse(localStorage.getItem(USERS_KEY)); return Array.isArray(v) ? v : []; }
  catch { return []; }
};
const writeUser = (u) => {
  const others = readUsers().filter((x) => x.id !== u.id);
  try { localStorage.setItem(USERS_KEY, JSON.stringify([...others, u])); }
  catch { throw new Error('Not enough browser storage to save the profile (try a smaller photo).'); }
};
const findUser = (key) => {
  const k = String(key || '').trim().toLowerCase();
  if (!k) return null;
  return readUsers().find((u) => u.email?.toLowerCase() === k || u.username?.toLowerCase() === k) || null;
};
// Session: localStorage when "remember me", else sessionStorage (closing the
// browser signs out). Activity logging reads it via utils/activity.js.
const saveSession = (u, remember) => {
  const store = remember ? localStorage : sessionStorage;
  (remember ? sessionStorage : localStorage).removeItem('auth_user');
  store.setItem('auth_user', JSON.stringify(u));
};
// The account's name and username live on the server (first_name / last_name /
// username). The rest of the profile the server has no field for is one
// account-wide preference, so it follows the account to every browser.
const PROFILE_PREF = 'acct:profile';
const EXTRAS = ['profession', 'job_title', 'qualifications', 'company', 'phone', 'location', 'state', 'bio', 'avatar', 'tour_done_at', 'codesigner_tour_done_at'];
const pickExtras = (o) => Object.fromEntries(EXTRAS.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const splitName = (name) => {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  return { first_name: parts.slice(0, -1).join(' ') || parts[0] || '', last_name: parts.length > 1 ? parts[parts.length - 1] : '' };
};
// what the Security pages and the dashboard need to know about the server account
const accountFacts = (a) => ({
  auth_provider: a.auth_provider || 'email',
  email_verified: !!a.email_verified,
  two_factor_enabled: !!a.two_factor_enabled,
  has_password: a.has_password !== false,
  country: a.country || '',
});

// A community profile with no name yet gets the account's own details, so a
// new user does not appear under their bare username. Never overwrites.
// The profile photo is one photo everywhere (dashboard, Community, project chat):
// the community profile holds the shared copy. A photo only one side has is
// copied to the other; returns the community photo when the account has none.
const seedCommunityProfile = async (u) => {
  try {
    const p = await communityApi.myProfile();
    const pick = (v, n) => String(v || '').slice(0, n);
    const patch = p.display_name ? {} : {
      display_name: pick(u.name, 80),
      headline: p.headline || pick(u.job_title, 120),
      company: p.company || pick(u.company, 120),
      qualifications: p.qualifications || pick(u.qualifications, 160),
      location: p.location || pick(u.location, 120),
    };
    if (!p.avatar && u.avatar) patch.avatar = u.avatar;
    if (Object.keys(patch).length) await communityApi.updateMyProfile(patch);
    return !u.avatar && p.avatar ? p.avatar : null;
  } catch { return null; /* community optional at sign-in */ }
};
const refreshSession = (u) => {
  for (const store of [localStorage, sessionStorage]) {
    if (store.getItem('auth_user')) store.setItem('auth_user', JSON.stringify(u));
  }
};

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Check if user is already logged in on mount
  useEffect(() => {
    // Check localStorage for existing session
    const savedUser = localStorage.getItem('auth_user') || sessionStorage.getItem('auth_user');

    // A session from before the accounts server (a 'local_' token, no JWT)
    // is not valid any more: sign in again.
    if (savedUser && !getTokens()?.refresh) {
      for (const s of [localStorage, sessionStorage]) { s.removeItem('auth_user'); s.removeItem('auth_token'); }
    } else if (savedUser) {
      // Prefer the stored account (it carries later profile edits).
      const parsed = JSON.parse(savedUser);
      const account = readUsers().find((u) => u.id === parsed.id) || parsed;
      if (!readUsers().some((u) => u.id === account.id)) { try { writeUser(account); } catch { /* full */ } }
      setUser(account);
      setProfile(account);
      // the server's facts (2FA, password, provider) and the account's saved
      // profile details (changed in another browser, tour done, ...)
      Promise.all([authApi.profile(), authApi.prefs().catch(() => null)]).then(([a, prefs]) => {
        const saved = prefs?.prefs?.[PROFILE_PREF]?.value;
        const next = { ...account, ...pickExtras(saved || {}), account: accountFacts(a) };
        try { writeUser(next); refreshSession(next); } catch { /* storage */ }
        setUser((u) => (u?.id === account.id ? next : u));
        setProfile((u) => (u?.id === account.id ? next : u));
      }).catch(() => { /* offline: keep the stored copy */ });
    }
    setLoading(false);
  }, []);

  // Tokens in hand: read the account from the server, match it to this
  // browser's local record (by email) and start the session.
  // Name / username: server first. Other details: the account preference,
  // else this browser's record (then copied up once).
  const completeSignIn = async (tokens, remember, extra = {}) => {
    setTokens(tokens, remember);
    const serverId = tokenUserId(tokens.access);
    let account = {};
    try { account = await authApi.profile(); } catch { /* profile optional */ }
    let saved = null;
    try { saved = (await authApi.prefs()).prefs?.[PROFILE_PREF]?.value || null; } catch { /* prefs optional */ }
    const email = account.email || extra.email || '';
    const local = findUser(email);
    const fullName = [account.first_name, account.last_name].filter(Boolean).join(' ');
    const u = {
      avatar: null,
      created_at: new Date().toISOString(),
      ...(local || {}),
      ...pickExtras(saved || {}),
      ...extra,
      id: local?.id || `user_srv_${serverId}`,
      server_id: serverId,
      email,
      username: account.username || local?.username || email.split('@')[0],
      name: fullName || extra.name || local?.name || account.username || email.split('@')[0],
      account: accountFacts(account),
    };
    // state chosen on the sign-up form (the server account keeps only the country)
    const pendingKey = `pending_state:${email}`;
    const pendingState = (() => { try { return localStorage.getItem(pendingKey) } catch { return null } })();
    if (pendingState && !u.state) u.state = pendingState;
    writeUser(u);
    await pullPrefs();   // this account's settings, load sets, theme and form drafts
    saveSession(u, remember);
    setUser(u);
    setProfile(u);
    // the server learns a name it does not have yet (sign-up form, or an older browser record)
    const realName = extra.name || local?.name;
    if (!fullName && realName && realName !== u.username && realName !== email.split('@')[0]) authApi.updateProfile(splitName(realName)).catch(() => {});
    if ((!saved || (pendingState && !saved.state)) && Object.keys(pickExtras(u)).length) authApi.putPref(PROFILE_PREF, pickExtras(u)).catch(() => {});
    if (pendingState) { try { localStorage.removeItem(pendingKey) } catch { /* storage */ } }
    seedCommunityProfile(u).then((photo) => {
      if (!photo) return;
      setUser((cur) => {
        if (!cur || cur.id !== u.id || cur.avatar) return cur;
        const next = { ...cur, avatar: photo };
        try { writeUser(next); refreshSession(next); } catch { /* storage */ }
        setProfile(next);
        return next;
      });
    });
    return u;
  };

  // credentials: { email (email or username), password }
  // -> { success } | { verify: email } (a code was emailed) | { twoFactor: pendingToken } | { error }
  const login = async (credentials, rememberMe) => {
    setError(null);
    try {
      const d = await authApi.login(String(credentials.email || credentials.username || '').trim(), credentials.password);
      if (d.requires_2fa) return { success: false, twoFactor: d.pending_token };
      const u = await completeSignIn(d, rememberMe);
      return { success: true, user: u };
    } catch (e) {
      if (e.data?.email_verification_required) {
        const email = Array.isArray(e.data.email) ? e.data.email[0] : e.data.email;
        return { success: false, verify: email };
      }
      setError(e.message);
      return { success: false, error: e.message };
    }
  };

  // Google in a popup. The popup must be opened in the click handler (pop-up
  // blockers), so it opens blank and is pointed at Google once the API has
  // started a sign-in session; the API's callback page closes it. The status
  // is polled; popup.closed is not used (Chrome reports it wrongly once
  // Google's page isolates the window), so isCancelled() ends the wait.
  // -> { success } | { twoFactor } | { cancelled } | { error }
  const loginWithGoogle = async (rememberMe, isCancelled = () => false) => {
    const popup = window.open('', 'sdh-google-signin', 'width=480,height=640');
    if (!popup) return { success: false, error: 'Allow pop-ups for this site to sign in with Google.' };
    try { popup.document.title = 'Sign in with Google'; popup.document.body.textContent = 'Opening Google…'; } catch { /* cross-origin */ }
    let session;
    try {
      session = await authApi.googleStart();
      popup.location.href = session.auth_url;
    } catch (e) {
      popup.close();
      return { success: false, error: e.message };
    }
    const deadline = Date.now() + 10 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 1500));
      if (isCancelled()) { try { popup.close(); } catch { /* gone */ } return { success: false, cancelled: true }; }
      let s;
      try { s = await authApi.googleStatus(session.session_id); }
      catch (e) { return { success: false, error: e.status === 404 ? 'The Google sign-in expired. Try again.' : e.message }; }
      if (!s.completed) continue;
      try { popup.close(); } catch { /* gone */ }
      if (s.failed) return { success: false, error: 'Google sign-in failed. Try again.' };
      if (s.requires_2fa) return { success: false, twoFactor: s.pending_token };
      const u = await completeSignIn({ access: s.access, refresh: s.refresh }, rememberMe);
      return { success: true, user: u };
    }
    return { success: false, error: 'The Google sign-in expired. Try again.' };
  };

  const verifyTwoFactor = async (pendingToken, code, rememberMe) => {
    try {
      const d = await authApi.verify2fa(pendingToken, code.trim());
      const u = await completeSignIn(d, rememberMe);
      return { success: true, user: u };
    } catch (e) {
      return { success: false, error: e.message };
    }
  };

  // userData: { email, username, password, country } (the web frontend's
  // register form). The server emails a 6-digit code; the account works after
  // verifyEmail().
  const register = async (userData) => {
    setError(null);
    const email = userData.email.trim().toLowerCase();
    try {
      await authApi.register({ email, username: userData.username.trim(), password: userData.password, country: userData.country });
      if (userData.state) { try { localStorage.setItem(`pending_state:${email}`, userData.state) } catch { /* storage */ } }
    } catch (e) {
      return { success: false, error: e.message, fields: e.fields };
    }
    return { success: true, verify: email };
  };

  const verifyEmail = async (email, code) => {
    const addr = email.trim().toLowerCase();
    try {
      const d = await authApi.verifyEmail(addr, code.trim());
      // (the server makes the personal organisation when the account is created)
      const u = await completeSignIn(d, true, { email: addr });
      return { success: true, user: u };
    } catch (e) {
      return { success: false, error: e.message };
    }
  };

  const resendVerification = async (email) => {
    try { await authApi.resendOtp(email.trim().toLowerCase()); return { success: true }; }
    catch (e) { return { success: false, error: e.message }; }
  };

  const logout = useCallback(async () => {
    setUser(null);
    setProfile(null);
    clearTokens();
    localStorage.removeItem('auth_user');
    sessionStorage.removeItem('auth_user');
    clearLocalPrefs();   // kept on the server; back at the next sign-in
    // organisations / projects stay: they belong to this browser's accounts
  }, []);

  // The refresh token expired or was revoked: sign out (ProtectedRoute then
  // shows the login page).
  useEffect(() => {
    const onExpired = () => { logout(); };
    window.addEventListener(SESSION_EXPIRED, onExpired);
    return () => window.removeEventListener(SESSION_EXPIRED, onExpired);
  }, [logout]);

  // Emails a 6-digit reset code.
  const forgotPassword = async (email) => {
    try { await authApi.forgotPassword(email.trim().toLowerCase()); return { success: true }; }
    catch (e) { return { success: false, error: e.message }; }
  };

  const resetPassword = async (email, code, newPassword) => {
    try { await authApi.resetPassword(email.trim().toLowerCase(), code.trim(), newPassword); return { success: true }; }
    catch (e) { return { success: false, error: e.message }; }
  };

  // Name / username / country go to the server account, the rest to the
  // account preference; the browser record mirrors both. The email is the
  // server's sign-in identity and is not changed here.
  // -> { success, user } | { success: false, error, fields }
  const updateProfile = async (profileData) => {
    if (!user) return { success: false, error: 'Not signed in' };
    const { email: _email, ...data } = profileData;
    const next = { ...user, ...data, updated_at: new Date().toISOString() };
    const server = {};
    if (data.name !== undefined && data.name.trim() !== (user.name || '')) Object.assign(server, splitName(data.name));
    if (data.username !== undefined && data.username.trim() && data.username.trim() !== user.username) server.username = data.username.trim();
    if (data.country !== undefined && data.country !== (user.account?.country || '')) server.country = data.country;
    try {
      if (Object.keys(server).length) {
        const r = await authApi.updateProfile(server);
        if (r?.profile) next.account = { ...user.account, ...accountFacts({ ...user.account, ...r.profile }) };
      }
      if (EXTRAS.some((k) => data[k] !== undefined && data[k] !== user[k])) await authApi.putPref(PROFILE_PREF, pickExtras(next));
      // the same photo on the community profile (shown in Community and project chat)
      if (data.avatar !== undefined && (data.avatar || null) !== (user.avatar || null)) await communityApi.updateMyProfile({ avatar: data.avatar || '' });
    } catch (e) {
      return { success: false, error: e.message, fields: e.fields };
    }
    try {
      writeUser(next);
      refreshSession(next);
    } catch (e) {
      return { success: false, error: e.message };
    }
    setProfile(next);
    setUser(next);
    return { success: true, user: next };
  };

  // Re-read the server facts (2FA on / off, password set) after a change.
  const refreshAccount = useCallback(async () => {
    let a;
    try { a = await authApi.profile(); } catch (e) { return { success: false, error: e.message }; }
    setUser((u) => {
      if (!u) return u;
      const next = { ...u, account: accountFacts(a) };
      try { writeUser(next); refreshSession(next); } catch { /* storage */ }
      setProfile(next);
      return next;
    });
    return { success: true, account: a };
  }, []);

  // Deletes the server account, then this browser's record of it.
  const deleteAccount = async () => {
    try { await authApi.deleteAccount(); } catch (e) { return { success: false, error: e.message }; }
    try { localStorage.setItem(USERS_KEY, JSON.stringify(readUsers().filter((u) => u.id !== user?.id))); } catch { /* storage */ }
    await logout();
    return { success: true };
  };

  const value = {
    user,
    profile,
    loading,
    error,
    login,
    verifyTwoFactor,
    loginWithGoogle,
    register,
    verifyEmail,
    resendVerification,
    logout,
    forgotPassword,
    resetPassword,
    updateProfile,
    refreshAccount,
    deleteAccount,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};