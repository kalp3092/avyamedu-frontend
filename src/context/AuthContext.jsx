import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import PropTypes from 'prop-types'
import i18n from '../i18n'
import api, { clearApiCache } from '../api/axios'

const AuthContext = createContext(null)

function safeParseJson(raw, fallback) {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function buildSavedAccountEntry(userData, accessToken, refreshToken) {
  return {
    user_id: userData.id,
    email: userData.email,
    phone: userData.phone ?? null,
    role: userData.role,
    first_name: userData.first_name,
    last_name: userData.last_name,
    full_name: userData.full_name,
    avatar: userData.avatar ?? null,
    org_id: userData.org_id ?? null,
    org_name: userData.org_name ?? null,
    org_logo_url: userData.org_logo_url ?? null,
    preferred_language: userData.preferred_language || 'en',
    teacher_id: userData.teacher_id ?? null,
    student_id: userData.student_id ?? null,
    grade: userData.grade ?? null,
    section: userData.section ?? null,
    access_token: accessToken,
    refresh_token: refreshToken,
    user_data: userData,
  }
}

function extractSavedUser(acc) {
  if (!acc) return null
  const base = acc.user_data && typeof acc.user_data === 'object' ? acc.user_data : {}
  return {
    ...base,
    id: base.id || acc.user_id,
    email: base.email ?? acc.email,
    phone: base.phone ?? acc.phone ?? null,
    role: base.role ?? acc.role,
    first_name: base.first_name ?? acc.first_name,
    last_name: base.last_name ?? acc.last_name,
    full_name: base.full_name ?? acc.full_name,
    avatar: base.avatar ?? acc.avatar ?? null,
    org_id: base.org_id ?? acc.org_id ?? null,
    org_name: base.org_name ?? acc.org_name ?? null,
    org_logo_url: base.org_logo_url ?? acc.org_logo_url ?? null,
    preferred_language: base.preferred_language ?? acc.preferred_language ?? 'en',
    teacher_id: base.teacher_id ?? acc.teacher_id ?? null,
    student_id: base.student_id ?? acc.student_id ?? null,
    grade: base.grade ?? acc.grade ?? null,
    section: base.section ?? acc.section ?? null,
  }
}

function getSavedAccountsList() {
  const parsed = safeParseJson(localStorage.getItem('educore_saved_accounts'), [])
  return Array.isArray(parsed) ? parsed : []
}

function syncSavedAccount(userData, accessToken, refreshToken, { upsert = false } = {}) {
  if (!userData?.id) return
  const savedList = getSavedAccountsList()
  const exists = savedList.some(acc => acc.user_id === userData.id)
  if (!exists && !upsert) return

  let nextList
  if (exists) {
    nextList = savedList.map(acc => {
      if (acc.user_id !== userData.id) return acc
      return buildSavedAccountEntry(
        userData,
        accessToken ?? acc.access_token,
        refreshToken ?? acc.refresh_token
      )
    })
  } else {
    nextList = [...savedList, buildSavedAccountEntry(userData, accessToken, refreshToken)]
  }
  localStorage.setItem('educore_saved_accounts', JSON.stringify(nextList))
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [linkedProfiles, setLinkedProfiles] = useState([])
  const lastAuthRefreshRef = useRef(0)

  const fetchLinkedProfiles = useCallback(async () => {
    try {
      const { data } = await api.get('/auth/linked-profiles')
      setLinkedProfiles(Array.isArray(data?.profiles) ? data.profiles : [])
    } catch {
      setLinkedProfiles([])
    }
  }, [])

  // Refreshes the cached profile from the server — the copy saved at login
  // never otherwise updates on its own, so a class/subject reassignment or
  // org branding change made after the session started would stay invisible
  // until the user logged out and back in. Stable via useCallback so the
  // poll/focus effect below doesn't need to depend on it.
  const refreshUser = useCallback(async () => {
    lastAuthRefreshRef.current = Date.now()
    try {
      const { data } = await api.get('/auth/me')
      const rawUser = data?.id ? data : (data?.user || data)
      if (!rawUser || typeof rawUser !== 'object' || Array.isArray(rawUser)) return null
      const nextUser = {
        ...rawUser,
        org_id: rawUser.org_id ?? data?.organization?.id ?? null,
        org_name: rawUser.org_name ?? data?.organization?.name ?? null,
        org_logo_url: rawUser.org_logo_url ?? data?.organization?.logo_url ?? null,
      }
      localStorage.setItem('user', JSON.stringify(nextUser))
      setUser(nextUser)
      syncSavedAccount(nextUser, null, null, { upsert: false })
      return nextUser
    } catch (err) {
      console.error('Failed to refresh user profile:', err)
      return null
    }
  }, [])

  const updateUser = useCallback((nextUser) => {
    if (!nextUser || typeof nextUser !== 'object' || Array.isArray(nextUser)) return null
    localStorage.setItem('user', JSON.stringify(nextUser))
    setUser(nextUser)
    syncSavedAccount(nextUser, null, null, { upsert: false })
    return nextUser
  }, [])

  const updateCredentialsSession = useCallback((data) => {
    const rawUser = data?.user && typeof data.user === 'object' ? data.user : (data?.id ? data : null)
    if (!rawUser || Array.isArray(rawUser)) return null
    const nextUser = {
      ...rawUser,
      org_id: rawUser.org_id ?? data?.organization?.id ?? null,
      org_name: rawUser.org_name ?? data?.organization?.name ?? null,
      org_logo_url: rawUser.org_logo_url ?? data?.organization?.logo_url ?? null,
    }
    const nextAccess = data?.access_token || data?.access || localStorage.getItem('access_token')
    const nextRefresh = data?.refresh_token || data?.refresh || localStorage.getItem('refresh_token')
    if (nextAccess) localStorage.setItem('access_token', nextAccess)
    if (nextRefresh) localStorage.setItem('refresh_token', nextRefresh)
    localStorage.setItem('user', JSON.stringify(nextUser))
    setUser(nextUser)
    syncSavedAccount(nextUser, nextAccess, nextRefresh, { upsert: false })
    fetchLinkedProfiles()
    return nextUser
  }, [fetchLinkedProfiles])

  // Persists the language choice to this account's own profile (not just
  // this device) and updates the cached user so the switch takes effect
  // immediately without waiting on the next poll.
  const changeLanguage = useCallback(async (language) => {
    const { data } = await api.patch('/auth/me/language', { language })
    const nextUser = data?.id ? data : (data?.user || data)
    localStorage.setItem('user', JSON.stringify(nextUser))
    setUser(nextUser)
    syncSavedAccount(nextUser, null, null, { upsert: false })
    return nextUser
  }, [])

  useEffect(() => {
    let active = true
    const token = localStorage.getItem('access_token')
    if (token) {
      const storedUser = safeParseJson(localStorage.getItem('user'), null)
      const hasValidStoredUser = Boolean(
        storedUser && typeof storedUser === 'object' && !Array.isArray(storedUser)
      )
      if (hasValidStoredUser) {
        setUser(storedUser)
        setLoading(false)
        // The cached copy could be arbitrarily stale — reconcile it
        // immediately against /auth/me rather than waiting on the poll.
        refreshUser()
      } else {
        // Keep loading=true until /auth/me settles so ProtectedRoute does
        // not redirect authenticated users to /login while recovering.
        refreshUser().finally(() => {
          if (active) setLoading(false)
        })
      }
    } else {
      setLoading(false)
    }
    return () => {
      active = false
    }
  }, [refreshUser])

  // Language is a per-account preference, not a per-device one — whichever
  // account is active drives the UI language. A fresh/different account
  // that never set one defaults to "en" from the backend, so switching
  // accounts (or logging out to no account) naturally falls back to English
  // unless that specific account chose Gujarati itself.
  useEffect(() => {
    i18n.changeLanguage(user?.preferred_language || 'en')
  }, [user?.preferred_language, user?.id])

  // Keeps every page's view of assigned_classes/subjects/org_name fresh without
  // each one having to remember to refetch itself — a single shared poll,
  // plus a cooldown-gated refresh when the tab becomes visible.
  useEffect(() => {
    if (!user) {
      setLinkedProfiles([])
      return
    }
    fetchLinkedProfiles()

    let interval = null
    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false
    const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

    const startPolling = () => {
      if (interval) return
      interval = setInterval(() => {
        if (isVisible() && isOnline()) {
          refreshUser()
        }
      }, 900000)
    }

    const stopPolling = () => {
      if (interval) {
        clearInterval(interval)
        interval = null
      }
    }

    if (isVisible()) {
      startPolling()
    }

    const handleVisibility = () => {
      if (isVisible()) {
        startPolling()
        if (isOnline() && Date.now() - lastAuthRefreshRef.current >= 120000) {
          refreshUser()
        }
      } else {
        stopPolling()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    return () => {
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibility)
    }
    // Depends on user?.id, not user itself — refreshUser() replaces the
    // whole user object every time it succeeds, and depending on the object
    // would tear down and restart this effect (and the interval) on every
    // single poll tick instead of only when the logged-in identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, refreshUser])

  const login = async (credentials, rememberMe = false) => {
    const { data } = await api.post('/auth/login', { ...credentials, remember_me: rememberMe })
    if (data.requires_profile_selection) {
      return data
    }
    localStorage.setItem('access_token', data.access)
    localStorage.setItem('refresh_token', data.refresh)
    localStorage.setItem('user', JSON.stringify(data.user))
    setUser(data.user)

    if (rememberMe) {
      syncSavedAccount(data.user, data.access, data.refresh, { upsert: true })
    }
    return data.user
  }

  const logout = () => {
    clearApiCache()
    const currentUserId = user?.id || safeParseJson(localStorage.getItem('user'), null)?.id

    const savedList = getSavedAccountsList().filter(acc => acc.user_id !== currentUserId)
    localStorage.setItem('educore_saved_accounts', JSON.stringify(savedList))

    if (savedList.length > 0) {
      const nextAcc = savedList[0]
      const nextUser = extractSavedUser(nextAcc)
      localStorage.setItem('access_token', nextAcc.access_token)
      localStorage.setItem('refresh_token', nextAcc.refresh_token)
      localStorage.setItem('user', JSON.stringify(nextUser))
      setUser(nextUser)
      refreshUser()
      return nextUser
    } else {
      localStorage.removeItem('access_token')
      localStorage.removeItem('refresh_token')
      localStorage.removeItem('user')
      setUser(null)
      return null
    }
  }

  const switchAccount = (targetUserId) => {
    let savedList = getSavedAccountsList()

    if (user?.id) {
      const accessToken = localStorage.getItem('access_token')
      const refreshToken = localStorage.getItem('refresh_token')
      const exists = savedList.some(acc => acc.user_id === user.id)
      const entry = buildSavedAccountEntry(user, accessToken, refreshToken)
      savedList = exists
        ? savedList.map(acc => (acc.user_id === user.id ? entry : acc))
        : [...savedList, entry]
    }

    const targetAcc = savedList.find(acc => acc.user_id === targetUserId)
    if (!targetAcc) return null

    clearApiCache()
    const nextUser = extractSavedUser(targetAcc)
    localStorage.setItem('access_token', targetAcc.access_token)
    localStorage.setItem('refresh_token', targetAcc.refresh_token)
    localStorage.setItem('user', JSON.stringify(nextUser))
    localStorage.setItem('educore_saved_accounts', JSON.stringify(savedList))
    setUser(nextUser)
    refreshUser()
    return nextUser
  }

  const switchRole = async (targetUserId) => {
    const { data } = await api.post('/auth/switch-role', { target_user_id: targetUserId })
    clearApiCache()
    localStorage.setItem('access_token', data.access)
    localStorage.setItem('refresh_token', data.refresh)
    localStorage.setItem('user', JSON.stringify(data.user))
    setUser(data.user)
    syncSavedAccount(data.user, data.access, data.refresh, { upsert: false })
    return data.user
  }

  const addAccount = () => {
    clearApiCache()
    let savedList = getSavedAccountsList()

    if (user?.id) {
      const accessToken = localStorage.getItem('access_token')
      const refreshToken = localStorage.getItem('refresh_token')
      const exists = savedList.some(acc => acc.user_id === user.id)
      const entry = buildSavedAccountEntry(user, accessToken, refreshToken)
      savedList = exists
        ? savedList.map(acc => (acc.user_id === user.id ? entry : acc))
        : [...savedList, entry]
      localStorage.setItem('educore_saved_accounts', JSON.stringify(savedList))
    }

    localStorage.removeItem('access_token')
    localStorage.removeItem('refresh_token')
    localStorage.removeItem('user')
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, loading, linkedProfiles, login, logout, switchAccount, switchRole, addAccount, refreshUser, updateUser, updateCredentialsSession, changeLanguage }}>
      {children}
    </AuthContext.Provider>
  )
}

AuthProvider.propTypes = {
  children: PropTypes.node,
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  return useContext(AuthContext)
}
