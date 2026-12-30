import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import api from '../api/axios'
import { useAuth } from './AuthContext'

const NotificationContext = createContext(null)

export function NotificationProvider({ children }) {
  const { user } = useAuth()
  const userId = user?.id
  const [notifState, setNotifState] = useState({
    userId,
    unreadCount: 0,
    unreadLoaded: false,
    lastCountChangeAt: 0,
  })
  const lastFetchRef = useRef(0)
  const prevCountRef = useRef(0)
  const activeUserIdRef = useRef(userId)
  const requestGenRef = useRef(0)

  const refreshUnreadCount = useCallback(async () => {
    const reqUserId = userId
    if (!reqUserId) return
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return
    const reqGen = ++requestGenRef.current
    lastFetchRef.current = Date.now()
    try {
      const { data } = await api.get('/notifications/unread-count')
      if (activeUserIdRef.current !== reqUserId || requestGenRef.current !== reqGen) return
      const nextCount = data?.count || 0
      const changed = nextCount !== prevCountRef.current
      if (changed) {
        prevCountRef.current = nextCount
      }
      setNotifState((prev) => ({
        userId: reqUserId,
        unreadCount: nextCount,
        unreadLoaded: true,
        lastCountChangeAt: changed ? Date.now() : (prev.userId === reqUserId ? prev.lastCountChangeAt : 0),
      }))
    } catch (err) {
      if (activeUserIdRef.current !== reqUserId || requestGenRef.current !== reqGen) return
      console.error('Failed to fetch unread notification count:', err)
    } finally {
      if (activeUserIdRef.current === reqUserId && requestGenRef.current === reqGen) {
        setNotifState((prev) => {
          if (prev.userId === reqUserId && prev.unreadLoaded) return prev
          return {
            userId: reqUserId,
            unreadCount: prev.userId === reqUserId ? prev.unreadCount : 0,
            unreadLoaded: true,
            lastCountChangeAt: prev.userId === reqUserId ? prev.lastCountChangeAt : 0,
          }
        })
      }
    }
  }, [userId])

  useEffect(() => {
    activeUserIdRef.current = userId
    requestGenRef.current += 1
    lastFetchRef.current = 0
    prevCountRef.current = 0
    setNotifState({
      userId,
      unreadCount: 0,
      unreadLoaded: false,
      lastCountChangeAt: 0,
    })

    if (!userId) {
      return
    }

    let interval = null
    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false
    const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

    const startPolling = () => {
      if (interval) return
      interval = setInterval(() => {
        if (isVisible() && isOnline()) {
          refreshUnreadCount()
        }
      }, 120000)
    }

    const stopPolling = () => {
      if (interval) {
        clearInterval(interval)
        interval = null
      }
    }

    refreshUnreadCount()
    if (isVisible()) {
      startPolling()
    }

    const onVis = () => {
      if (isVisible()) {
        startPolling()
        if (isOnline() && Date.now() - lastFetchRef.current > 60000) {
          refreshUnreadCount()
        }
      } else {
        stopPolling()
      }
    }

    const onOnline = () => {
      if (isVisible() && Date.now() - lastFetchRef.current > 60000) {
        refreshUnreadCount()
      }
    }

    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('online', onOnline)
    return () => {
      requestGenRef.current += 1
      stopPolling()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('online', onOnline)
    }
  }, [userId, refreshUnreadCount])

  const isCurrentUser = notifState.userId === userId
  const unreadCount = isCurrentUser ? notifState.unreadCount : 0
  const unreadLoaded = isCurrentUser ? notifState.unreadLoaded : false
  const lastCountChangeAt = isCurrentUser ? notifState.lastCountChangeAt : 0

  return (
    <NotificationContext.Provider value={{ unreadCount, unreadLoaded, lastCountChangeAt, refreshUnreadCount }}>
      {children}
    </NotificationContext.Provider>
  )
}

export function useNotifications() {
  return useContext(NotificationContext)
}
