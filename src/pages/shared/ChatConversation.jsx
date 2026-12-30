import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getDateLocale } from '../../utils/dateFormat'
import { useAuth } from '../../context/AuthContext'
import DashboardLayout from '../../components/layout/DashboardLayout'
import ConversationSidebar from '../../components/chat/ConversationSidebar'
import api from '../../api/axios'
import Icon from '../../components/common/Icon'

export default function ChatConversation() {
  const { t, i18n } = useTranslation()
  const locale = getDateLocale(i18n?.language || 'en')
  const { conversationId } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = user?.role || 'student'

  const [messages, setMessages] = useState([])
  const [inputText, setInputText] = useState('')
  const [recipient, setRecipient] = useState(null)

  // Media Attachment & Send States
  const [selectedFiles, setSelectedFiles] = useState([])
  const [isUploading, setIsUploading] = useState(false)
  const [isAttachmentMenuOpen, setIsAttachmentMenuOpen] = useState(false)

  // Specific hidden input refs matched to attachment options
  const docInputRef = useRef(null)
  const cameraInputRef = useRef(null)
  const galleryInputRef = useRef(null)
  const audioInputRef = useRef(null)

  // Delete Options Menu State
  const [activeMenuId, setActiveMenuId] = useState(null)

  const messagesEndRef = useRef(null)
  const userId = user?.id
  const tRef = useRef(t)
  tRef.current = t

  // Scroll to bottom helper
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView?.({ behavior: 'smooth' })
  }

  // Resolve backend static upload hosts dynamically
  const getAttachmentUrl = (url) => {
    if (!url) return ''
    if (url.startsWith('http://') || url.startsWith('https://')) return url
    const apiBase = import.meta.env.VITE_API_URL || 'http://localhost:8000/api'
    const backendHost = apiBase.replace('/api', '')
    return `${backendHost}${url}`
  }

  const emitUnreadFromConversations = useCallback((convList) => {
    if (typeof window === 'undefined' || typeof window.dispatchEvent !== 'function') return
    const total = Array.isArray(convList)
      ? convList.reduce((sum, c) => sum + (c.conversation_id === conversationId ? 0 : (c.unread_count || 0)), 0)
      : 0
    window.dispatchEvent(new CustomEvent('avyamedu:chat-unread', { detail: { unreadCount: total } }))
  }, [conversationId])

  // Fetch historical messages & recipient details
  const loadChatDetails = useCallback(async () => {
    if (!userId || !conversationId) return
    const translate = tRef.current
    try {
      // 1. Fetch messages
      const { data } = await api.get(`/chat/messages/${conversationId}`)
      setMessages(Array.isArray(data) ? data : [])

      // 2. Mark messages as read
      await api.put(`/chat/conversations/${conversationId}/read`).catch(() => {})

      // 3. Find other participant info from conversations list
      const resConv = await api.get('/chat/conversations')
      const convList = Array.isArray(resConv.data) ? resConv.data : []
      emitUnreadFromConversations(convList)
      const match = convList.find((c) => c.conversation_id === conversationId)
      if (match) {
        setRecipient({
          id: match.other_user_id,
          full_name: match.other_user_name,
          avatar: match.other_user_avatar,
          role: match.other_user_role || translate('chatConversation.contact'),
        })
      } else {
        // Fallback: decode recipient user ID from conversationId and fetch profile
        const parts = conversationId.split('__')
        const otherUserId = parts.find((id) => id !== userId)
        try {
          const userRes = await api.get(`/chat/users/${otherUserId}`)
          setRecipient({
            id: userRes.data.id,
            full_name: userRes.data.full_name,
            avatar: userRes.data.avatar,
            role: userRes.data.role || translate('chatConversation.contact'),
          })
        } catch {
          setRecipient({
            id: otherUserId,
            full_name: translate('chatConversation.recipientFallback'),
            avatar: null,
            role: translate('chatConversation.contact'),
          })
        }
      }
    } catch (err) {
      console.error('Failed to load chat conversation details:', err)
    }
  }, [userId, conversationId, emitUnreadFromConversations])

  useEffect(() => {
    // Lock body scroll to prevent page double scrollbars
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [])

  useEffect(() => {
    if (userId && conversationId) {
      loadChatDetails()
      setActiveMenuId(null)
      setSelectedFiles([])
      setIsAttachmentMenuOpen(false)
    }
  }, [userId, conversationId, loadChatDetails])

  // Visibility and online-gated 10s HTTP polling for new messages
  useEffect(() => {
    if (!userId || !conversationId) return

    let cancelled = false
    let pollTimer = null
    const isOnline = () => typeof navigator === 'undefined' || navigator.onLine !== false
    const isVisible = () => typeof document === 'undefined' || document.visibilityState === 'visible'

    const pollMessages = async () => {
      if (cancelled || !isVisible() || !isOnline()) return
      try {
        const { data } = await api.get(`/chat/messages/${conversationId}`)
        if (cancelled) return
        const nextList = Array.isArray(data) ? data : []
        setMessages(nextList)
        const hasUnreadIncoming = nextList.some((m) => m.sender_id !== userId && !m.is_read)
        if (hasUnreadIncoming) {
          api.put(`/chat/conversations/${conversationId}/read`).catch(() => {})
        }
      } catch (err) {
        console.error('Failed to poll chat messages:', err)
      }
    }

    const startPolling = () => {
      if (pollTimer) return
      pollTimer = setInterval(pollMessages, 10000)
    }

    const stopPolling = () => {
      if (pollTimer) {
        clearInterval(pollTimer)
        pollTimer = null
      }
    }

    if (isVisible()) {
      startPolling()
    }

    const handleVisibility = () => {
      if (isVisible()) {
        startPolling()
        pollMessages()
      } else {
        stopPolling()
      }
    }

    const handleOnline = () => {
      if (isVisible()) {
        startPolling()
        pollMessages()
      }
    }

    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('online', handleOnline)

    return () => {
      cancelled = true
      stopPolling()
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('online', handleOnline)
    }
  }, [userId, conversationId])

  useEffect(() => {
    scrollToBottom()
  }, [messages])

  // File picker handler
  const handleFileSelect = (e) => {
    const files = Array.from(e.target.files)
    if (!files.length) return

    const newFiles = files.map((file) => {
      const isImg = file.type.startsWith('image/')
      return {
        file,
        name: file.name,
        type: file.type,
        previewUrl: isImg ? URL.createObjectURL(file) : null,
      }
    })

    setSelectedFiles((prev) => [...prev, ...newFiles])
    e.target.value = '' // Reset native selector value
  }

  const handleRemoveSelectedFile = (idx) => {
    setSelectedFiles((prev) => {
      const target = prev[idx]
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl)
      return prev.filter((_, i) => i !== idx)
    })
  }

  // Handle message submission over HTTP POST
  const handleSendMessage = async (e) => {
    e.preventDefault()
    if ((!inputText.trim() && selectedFiles.length === 0) || isUploading) return

    setIsUploading(true)
    const uploadedUrls = []

    try {
      // 1. Upload files to the storage endpoints
      for (const sf of selectedFiles) {
        const formData = new FormData()
        formData.append('file', sf.file)

        const { data } = await api.post('/upload', formData, {
          headers: { 'Content-Type': 'multipart/form-data' },
        })
        if (data?.url) {
          uploadedUrls.push(data.url)
        }
      }
    } catch (err) {
      console.error('Failed to upload files:', err)
      alert(t('chatConversation.failedToUpload'))
      setIsUploading(false)
      return
    }

    try {
      // 2. Submit message over HTTP POST
      const { data: created } = await api.post(`/chat/messages/${conversationId}`, {
        content: inputText,
        attachments: uploadedUrls,
      })

      if (created && created.id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === created.id)) return prev
          return [...prev, created]
        })
      }

      // Cleanup states on successful send
      setInputText('')
      selectedFiles.forEach((sf) => {
        if (sf.previewUrl) URL.revokeObjectURL(sf.previewUrl)
      })
      setSelectedFiles([])
    } catch (err) {
      console.error('Failed to send message:', err)
    } finally {
      setIsUploading(false)
    }
  }

  // Handle Delete Action over HTTP DELETE
  const handleDeleteMessage = async (messageId) => {
    setActiveMenuId(null)
    if (!window.confirm(t('chatConversation.confirmDeleteMessage'))) return
    try {
      await api.delete(`/chat/messages/${conversationId}/${messageId}`)
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, content: '', attachments: [], is_deleted: true } : m))
      )
    } catch (err) {
      console.error('Failed to delete message:', err)
    }
  }

  // Format timestamp for display
  const formatMsgTime = (timeStr) => {
    if (!timeStr) return ''
    try {
      const date = new Date(timeStr)
      return date.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
    } catch {
      return ''
    }
  }

  // Group messages chronologically by date headers (e.g. "Today", "Yesterday", "July 2")
  const renderMessageGroups = () => {
    const groups = {}
    messages.forEach((m) => {
      try {
        const d = new Date(m.created_at)
        const dateStr = d.toDateString()
        if (!groups[dateStr]) groups[dateStr] = []
        groups[dateStr].push(m)
      } catch {
        if (!groups['Unknown']) groups['Unknown'] = []
        groups['Unknown'].push(m)
      }
    })

    const formatHeaderDate = (dateStr) => {
      if (dateStr === 'Unknown') return t('chatConversation.systemMessages')
      const date = new Date(dateStr)
      const now = new Date()
      const yesterday = new Date()
      yesterday.setDate(now.getDate() - 1)

      if (date.toDateString() === now.toDateString()) return t('chatConversation.today')
      if (date.toDateString() === yesterday.toDateString()) return t('chatConversation.yesterday')
      return date.toLocaleDateString(locale, { weekday: 'long', month: 'short', day: 'numeric' })
    }

    return Object.keys(groups).map((dateStr) => (
      <div key={dateStr} className="space-y-4">
        {/* Date Divider Header */}
        <div className="flex justify-center my-4 animate-fadeIn">
          <span className="px-3 py-1 bg-surface-container-high/60 text-outline text-[9px] font-bold uppercase rounded-full tracking-wider shadow-xs">
            {formatHeaderDate(dateStr)}
          </span>
        </div>

        {/* Group Messages */}
        {groups[dateStr].map((msg, index) => {
          const isMine = msg.sender_id === userId
          const isMenuOpen = activeMenuId === msg.id
          return (
            <div
              key={msg.id || index}
              className={`flex ${isMine ? 'justify-end' : 'justify-start'} animate-fadeIn group/msg relative`}
            >
              <div className={`flex flex-col max-w-[70%] ${isMine ? 'items-end' : 'items-start'}`}>
                <div className="flex items-center gap-2 max-w-full">
                  {/* Delete options menu for my own active messages */}
                  {isMine && !msg.is_deleted && (
                    <div className="relative opacity-0 group-hover/msg:opacity-100 transition-opacity duration-150 shrink-0">
                      <button
                        type="button"
                        onClick={() => setActiveMenuId(isMenuOpen ? null : msg.id)}
                        className="w-6 h-6 flex items-center justify-center rounded-full hover:bg-surface-container text-outline hover:text-on-surface"
                      >
                        <Icon name="more_vert" className="text-sm" />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 bottom-7 z-30 bg-surface-container-lowest border border-outline-variant/35 rounded-xl shadow-lg p-1 w-24 text-left animate-scaleIn">
                          <button
                            type="button"
                            onClick={() => handleDeleteMessage(msg.id)}
                            className="w-full px-2.5 py-1.5 hover:bg-red-50 rounded-lg text-[10px] font-bold text-error flex items-center gap-1.5 cursor-pointer border-none bg-transparent"
                          >
                            <Icon name="delete" className="text-xs" />
                            <span>{t('chatConversation.delete')}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Message bubble content */}
                  <div
                    className={`px-4 py-2.5 rounded-2xl shadow-xs text-xs leading-relaxed ${
                      isMine
                        ? 'bg-primary text-on-primary rounded-tr-none'
                        : 'bg-surface-container-lowest border border-outline-variant/25 text-on-surface rounded-tl-none'
                    } ${msg.is_deleted ? 'italic opacity-60 bg-surface-container text-on-surface-variant line-through border border-dashed border-outline-variant' : ''}`}
                  >
                    {/* Render message attachments */}
                    {msg.attachments && msg.attachments.length > 0 && !msg.is_deleted && (
                      <div className="space-y-2 mb-2">
                        {msg.attachments.map((attUrl, attIdx) => {
                          const fullUrl = getAttachmentUrl(attUrl)
                          const ext = attUrl.split('.').pop().toLowerCase()
                          const isImg = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext)
                          const isVid = ['mp4', 'webm', 'ogg'].includes(ext)
                          const isAud = ['mp3', 'wav', 'm4a'].includes(ext)

                          if (isImg) {
                            return (
                              <img
                                key={attIdx}
                                src={fullUrl}
                                alt="Attachment"
                                onClick={() => window.open(fullUrl, '_blank')}
                                className="max-w-full max-h-48 object-cover rounded-xl mt-1 cursor-pointer border border-outline-variant/10 shadow-xs hover:opacity-95 transition-opacity"
                              />
                            )
                          }

                          if (isVid) {
                            return (
                              <video
                                key={attIdx}
                                src={fullUrl}
                                controls
                                className="max-w-full rounded-xl mt-1 shadow-xs border border-outline-variant/10"
                              />
                            )
                          }

                          if (isAud) {
                            return (
                              <audio
                                key={attIdx}
                                src={fullUrl}
                                controls
                                className="max-w-full mt-1 scale-95 origin-left"
                              />
                            )
                          }

                          const fileName = attUrl.split('/').pop()
                          return (
                            <a
                              key={attIdx}
                              href={fullUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className={`flex items-center gap-2 p-2.5 rounded-xl border border-outline-variant/20 transition-colors mt-1 ${
                                isMine
                                  ? 'bg-primary-container/10 hover:bg-primary-container/20 text-on-primary'
                                  : 'bg-surface-container-high/40 hover:bg-surface-container-high text-on-surface'
                              }`}
                            >
                              <Icon name="description" className="text-xl" />
                              <div className="text-left min-w-0 flex-1">
                                <p className="text-[10px] font-bold truncate leading-tight">{fileName}</p>
                                <p className="text-[8px] opacity-75 font-semibold uppercase">{t('chatConversation.document')}</p>
                              </div>
                              <Icon name="download" className="text-base" />
                            </a>
                          )
                        })}
                      </div>
                    )}

                    {/* Content text */}
                    {msg.content && (
                      <p className="whitespace-pre-wrap text-left break-words">{msg.content}</p>
                    )}
                  </div>
                </div>

                {/* Timestamp & metadata */}
                <div className="flex items-center gap-1 mt-1 px-1">
                  <span className="text-[9px] text-outline font-bold">
                    {formatMsgTime(msg.created_at)}
                  </span>
                  {isMine && !msg.is_deleted && (
                    <Icon
                      name={msg.is_read ? 'done_all' : 'done'}
                      className={`text-[13px] ${msg.is_read ? 'text-primary' : 'text-outline/70'}`}
                    />
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    ))
  }

  // Simulated presence status
  const isOnline = recipient?.id ? recipient.id.charCodeAt(recipient.id.length - 1) % 2 === 0 : false

  return (
    <DashboardLayout fixedHeight={true} noPadding={true}>
      <div className="flex flex-1 overflow-hidden h-full min-h-0">

        {/* Left Pane: Hide on mobile, show on desktop */}
        <div className="hidden md:block w-80 lg:w-96 shrink-0 h-full">
          <ConversationSidebar activeConversationId={conversationId} />
        </div>

        {/* Right Pane: Active Message Feed Workspace */}
        <div className="flex-1 flex flex-col h-full bg-[#F5F3FB]">

          {/* Header */}
          <div className="p-4 border-b border-outline-variant/20 flex items-center justify-between bg-surface-container-lowest shadow-sm">
            <div className="flex items-center gap-3">
              {/* Back navigation button (mobile only) */}
              <button
                onClick={() => navigate(`/${role}/chat`)}
                className="md:hidden w-8 h-8 rounded-full flex items-center justify-center hover:bg-surface-container-low text-on-surface transition-colors"
              >
                <Icon name="arrow_back" className="text-base" />
              </button>

              {/* Recipient info */}
              <div className="relative">
                <div className="w-9 h-9 rounded-full bg-primary-fixed text-primary flex items-center justify-center font-bold text-xs border border-outline-variant/20 shadow-sm">
                  {recipient?.avatar ? (
                    <img src={recipient.avatar} alt={recipient.full_name} className="w-full h-full object-cover" />
                  ) : (
                    <span>{recipient?.full_name?.[0]?.toUpperCase() || 'U'}</span>
                  )}
                </div>
                {isOnline && (
                  <div className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-emerald-500 rounded-full border-2 border-white shadow-sm" />
                )}
              </div>

              <div className="text-left">
                <h3 className="text-xs font-bold text-on-surface leading-tight">
                  {recipient?.full_name || t('chatConversation.loadingChat')}
                </h3>
                <p className="text-[9px] text-outline font-semibold uppercase flex items-center gap-1 mt-0.5">
                  <span>{recipient?.role || t('chatConversation.contact')}</span>
                </p>
              </div>
            </div>
          </div>

          {/* Messages Stream list */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5 min-h-0">
            {renderMessageGroups()}
            <div ref={messagesEndRef} />
          </div>

          {/* Hidden File Picker Inputs matched to attachment categories */}
          <input
            type="file"
            ref={docInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt"
            multiple
          />
          <input
            type="file"
            ref={cameraInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,video/*"
            capture="environment"
          />
          <input
            type="file"
            ref={galleryInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,video/*"
            multiple
          />
          <input
            type="file"
            ref={audioInputRef}
            onChange={handleFileSelect}
            className="hidden"
            accept="audio/*"
            multiple
          />

          {/* Attachment Tray Preview area */}
          {selectedFiles.length > 0 && (
            <div className="px-4 py-3 border-t border-outline-variant/15 flex items-center gap-2.5 flex-wrap bg-surface-container-lowest/90 animate-fadeIn">
              {selectedFiles.map((sf, idx) => (
                <div key={idx} className="relative bg-surface-container p-2 rounded-2xl flex items-center gap-2.5 border border-outline-variant/30 min-w-0 max-w-[200px] shadow-xs">
                  {sf.previewUrl ? (
                    <img src={sf.previewUrl} className="w-9 h-9 rounded-xl object-cover border border-outline-variant/15" />
                  ) : (
                    <div className="w-9 h-9 rounded-xl bg-primary-fixed text-primary flex items-center justify-center border border-outline-variant/15">
                      <Icon name="description" className="text-lg" />
                    </div>
                  )}
                  <div className="text-left flex-1 min-w-0 pr-4">
                    <p className="text-[9px] font-bold text-on-surface truncate leading-tight">{sf.name}</p>
                    <p className="text-[7px] text-outline font-semibold uppercase">{(sf.file.size / 1024).toFixed(0)} {t('chatConversation.kb')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRemoveSelectedFile(idx)}
                    className="absolute -top-1 -right-1 bg-surface-container-highest hover:bg-error hover:text-on-error w-4.5 h-4.5 rounded-full flex items-center justify-center text-[10px] text-outline border border-surface shadow-sm cursor-pointer transition-colors"
                  >
                    <Icon name="close" className="text-[11px]" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Message Input Box Form */}
          <div className="p-3 border-t border-outline-variant/20 bg-surface-container-lowest">
            <form onSubmit={handleSendMessage} className="flex gap-2 items-center">

              {/* Paperclip attachment menu toggler */}
              <div className="relative">
                <button
                  type="button"
                  disabled={isUploading}
                  onClick={() => setIsAttachmentMenuOpen(!isAttachmentMenuOpen)}
                  className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center shadow-xs transition-colors active:scale-95 duration-100 cursor-pointer border-none disabled:opacity-55 ${
                    isAttachmentMenuOpen
                      ? 'bg-primary text-on-primary'
                      : 'bg-surface-container-low hover:bg-surface-container-high text-primary'
                  }`}
                >
                  <Icon name={isAttachmentMenuOpen ? 'close' : 'add'} className="text-lg" />
                </button>

                {/* Floating Attachment Menu */}
                {isAttachmentMenuOpen && (
                  <div className="absolute bottom-12 left-0 mb-2 bg-surface-container-lowest border border-outline-variant/30 rounded-2xl shadow-xl p-3.5 flex gap-4 animate-scaleIn z-50">
                    {/* Document */}
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          docInputRef.current.click()
                          setIsAttachmentMenuOpen(false)
                        }}
                        className="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-700 text-white flex items-center justify-center shadow-md active:scale-95 duration-100 border-none cursor-pointer"
                      >
                        <Icon name="description" className="text-lg" />
                      </button>
                      <span className="text-[9px] font-bold text-outline">{t('chatConversation.documentLabel')}</span>
                    </div>

                    {/* Camera */}
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          cameraInputRef.current.click()
                          setIsAttachmentMenuOpen(false)
                        }}
                        className="w-11 h-11 rounded-full bg-pink-600 hover:bg-pink-700 text-white flex items-center justify-center shadow-md active:scale-95 duration-100 border-none cursor-pointer"
                      >
                        <Icon name="photo_camera" className="text-lg" />
                      </button>
                      <span className="text-[9px] font-bold text-outline">{t('chatConversation.camera')}</span>
                    </div>

                    {/* Gallery */}
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          galleryInputRef.current.click()
                          setIsAttachmentMenuOpen(false)
                        }}
                        className="w-11 h-11 rounded-full bg-teal-600 hover:bg-teal-700 text-white flex items-center justify-center shadow-md active:scale-95 duration-100 border-none cursor-pointer"
                      >
                        <Icon name="image" className="text-lg" />
                      </button>
                      <span className="text-[9px] font-bold text-outline">{t('chatConversation.gallery')}</span>
                    </div>

                    {/* Audio */}
                    <div className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          audioInputRef.current.click()
                          setIsAttachmentMenuOpen(false)
                        }}
                        className="w-11 h-11 rounded-full bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center shadow-md active:scale-95 duration-100 border-none cursor-pointer"
                      >
                        <Icon name="volume_up" className="text-lg" />
                      </button>
                      <span className="text-[9px] font-bold text-outline">{t('chatConversation.audio')}</span>
                    </div>
                  </div>
                )}
              </div>

              <input
                type="text"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={isUploading ? t('chatConversation.uploadingFiles') : t('chatConversation.typeMessage')}
                disabled={isUploading}
                className="flex-1 px-4 py-3 border border-outline bg-surface-container-low rounded-2xl text-xs font-semibold focus:outline-none focus:border-primary text-on-surface disabled:opacity-75"
              />

              <button
                type="submit"
                disabled={(!inputText.trim() && selectedFiles.length === 0) || isUploading}
                className="w-10 h-10 shrink-0 bg-primary text-on-primary rounded-full flex items-center justify-center shadow-md hover:bg-opacity-95 disabled:opacity-40 transition-colors active:scale-95 duration-100 cursor-pointer border-none"
              >
                {isUploading ? (
                  <div className="w-4 h-4 border-2 border-on-primary border-t-transparent rounded-full animate-spin" />
                ) : (
                  <Icon name="send" className="text-base" />
                )}
              </button>
            </form>
          </div>

        </div>

      </div>
    </DashboardLayout>
  )
}
