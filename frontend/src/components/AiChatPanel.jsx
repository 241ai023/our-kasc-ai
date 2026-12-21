import { useEffect, useRef, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { askAiQuestion, getChatHistory } from '../services/api'

const LEARNING_MODES = [
  {
    id: 'qa',
    label: 'Q&A',
    placeholder: 'Ask a question based on the approved materials...',
    buttonLabel: 'Ask AI',
    requiresInput: true,
  },
  {
    id: 'simplify',
    label: 'Simplify',
    placeholder: 'Enter a difficult concept or topic to simplify (e.g., Round Robin)...',
    buttonLabel: 'Simplify',
    requiresInput: true,
  },
  {
    id: 'summarize',
    label: 'Summarize',
    placeholder: 'Enter a topic to summarize (or leave blank for a full single-PDF summary)...',
    buttonLabel: 'Summarize',
    requiresInput: false,
  },
  {
    id: 'define',
    label: 'Define Term',
    placeholder: 'Enter a technical term to define (e.g., Deadlock, Starvation)...',
    buttonLabel: 'Define',
    requiresInput: true,
  },
  {
    id: 'translate',
    label: 'Translate',
    placeholder: 'Enter a topic to translate (or leave blank for a single-PDF overview)...',
    buttonLabel: 'Translate',
    requiresInput: false,
  },
]

const TRANSLATION_LANGUAGES = [
  'Tamil',
  'Hindi',
  'Malayalam',
  'Telugu',
  'Kannada',
  'French',
  'Spanish',
]

const modeBadgeLabels = {
  qa: 'Q&A',
  simplify: 'Simplified',
  summarize: 'Summary',
  define: 'Definition',
  translate: 'Translation',
}

const markdownComponents = {
  p: ({ children }) => <p className="mb-2 last:mb-0 leading-relaxed">{children}</p>,
  ul: ({ children }) => <ul className="list-disc pl-5 mb-2 space-y-1">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal pl-5 mb-2 space-y-1">{children}</ol>,
  li: ({ children }) => <li className="leading-relaxed">{children}</li>,
  strong: ({ children }) => <strong className="font-semibold text-slate-900">{children}</strong>,
  h1: ({ children }) => <h4 className="text-base font-bold text-slate-900 mt-3 mb-1">{children}</h4>,
  h2: ({ children }) => <h4 className="text-sm font-bold text-slate-900 mt-3 mb-1">{children}</h4>,
  h3: ({ children }) => <h5 className="text-sm font-semibold text-slate-900 mt-2 mb-1">{children}</h5>,
  code: ({ children }) => (
    <code className="px-1.5 py-0.5 rounded bg-slate-100 text-indigo-700 text-xs font-mono">
      {children}
    </code>
  ),
}

function AiChatPanel({ token, chatScope, onClose }) {
  const [messages, setMessages] = useState([])
  const [mode, setMode] = useState('qa')
  const [targetLanguage, setTargetLanguage] = useState('Tamil')
  const [question, setQuestion] = useState('')
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const bottomRef = useRef(null)

  const currentModeConfig =
    LEARNING_MODES.find((m) => m.id === mode) || LEARNING_MODES[0]

  const isMultiDocScope = !chatScope?.documentId
  const inputRequired =
    currentModeConfig.requiresInput ||
    (isMultiDocScope && (mode === 'summarize' || mode === 'translate'))

  useEffect(() => {
    async function loadHistory() {
      if (!token || !chatScope) return
      setLoadingHistory(true)
      setError('')
      try {
        const data = await getChatHistory(token, {
          documentId: chatScope.documentId || '',
          subjectId: chatScope.documentId ? '' : chatScope.subjectId || '',
        })
        setMessages(data)
      } catch (err) {
        setError(err.message || 'Could not load chat history.')
      } finally {
        setLoadingHistory(false)
      }
    }

    loadHistory()
  }, [token, chatScope?.documentId, chatScope?.subjectId])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  async function handleSubmit(e) {
    e.preventDefault()
    const trimmed = question.trim()

    if (sending) return
    if (inputRequired && !trimmed) return

    setError('')
    setSending(true)

    try {
      const response = await askAiQuestion(token, {
        mode,
        question: trimmed,
        documentId: chatScope.documentId || null,
        subjectId: chatScope.subjectId || null,
        targetLanguage: mode === 'translate' ? targetLanguage : null,
      })
      setMessages((prev) => [...prev, response])
      setQuestion('')
    } catch (err) {
      setError(err.message || 'Failed to get a response from the AI assistant.')
    } finally {
      setSending(false)
    }
  }

  const isSubmitDisabled = sending || (inputRequired && !question.trim())

  return (
    <div className="bg-white rounded-2xl border border-indigo-200 shadow-md overflow-hidden flex flex-col">
      {/* Chat Header */}
      <div className="bg-indigo-600 text-white px-6 py-4 flex items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider bg-indigo-500 px-2 py-0.5 rounded">
              AI Learning Assistant
            </span>
            <span className="text-xs font-semibold bg-white/15 px-2 py-0.5 rounded">
              {chatScope.badge}
            </span>
          </div>
          <h3 className="mt-1 text-base font-bold">{chatScope.title}</h3>
          <p className="text-xs text-indigo-100">{chatScope.subtitle}</p>
        </div>

        <button
          onClick={onClose}
          className="px-3 py-1.5 text-xs font-medium bg-white/15 hover:bg-white/25 rounded-lg transition cursor-pointer"
        >
          Close Chat
        </button>
      </div>

      {/* Mode Selector Bar */}
      <div className="px-6 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {LEARNING_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setMode(m.id)
                setError('')
              }}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition cursor-pointer ${
                mode === m.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {mode === 'translate' && (
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">
              Language:
            </label>
            <select
              value={targetLanguage}
              onChange={(e) => setTargetLanguage(e.target.value)}
              className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              {TRANSLATION_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Chat Messages Area */}
      <div className="p-6 space-y-5 max-h-[520px] overflow-y-auto bg-slate-50">
        {loadingHistory ? (
          <p className="text-sm text-slate-500 text-center py-6">
            Loading conversation history...
          </p>
        ) : messages.length === 0 ? (
          <div className="text-center py-8 space-y-2">
            <p className="text-sm font-medium text-slate-700">
              Start studying “{chatScope.title}”
            </p>
            <p className="text-xs text-slate-500">
              Choose a learning mode above — ask a question, simplify a concept, summarize, define a term, or translate while keeping technical terms intact.
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const hasSources = Array.isArray(msg.sources) && msg.sources.length > 0
            return (
              <div key={msg.id} className="space-y-3">
                {/* Student Prompt Bubble */}
                <div className="flex justify-end">
                  <div className="max-w-2xl bg-indigo-600 text-white rounded-2xl rounded-tr-sm px-4 py-3 text-sm shadow-sm space-y-1">
                    <span className="inline-block text-[10px] font-bold uppercase tracking-wider bg-white/20 px-2 py-0.5 rounded">
                      {modeBadgeLabels[msg.mode] || 'Q&A'}
                    </span>
                    <p className="whitespace-pre-wrap">{msg.question}</p>
                  </div>
                </div>

                {/* AI Answer Bubble */}
                <div className="flex justify-start">
                  <div className="max-w-3xl w-full bg-white border border-slate-200 rounded-2xl rounded-tl-sm p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-indigo-700">
                        OUR KASC AI
                      </span>
                      <div className="flex items-center gap-2">
                        {typeof msg.response_time_ms === 'number' && (
                          <span className="text-[11px] text-slate-400">
                            {(msg.response_time_ms / 1000).toFixed(2)}s
                          </span>
                        )}
                        <span
                          className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            hasSources
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-700'
                          }`}
                        >
                          {hasSources
                            ? `Grounded in ${msg.sources.length} source${
                                msg.sources.length > 1 ? 's' : ''
                              }`
                            : 'Insufficient document support'}
                        </span>
                      </div>
                    </div>

                    <div className="text-sm text-slate-800">
                      <ReactMarkdown components={markdownComponents}>
                        {msg.answer}
                      </ReactMarkdown>
                    </div>

                    {hasSources && (
                      <div className="pt-3 border-t border-slate-100 space-y-2">
                        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wide">
                          Source References
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {msg.sources.map((src, idx) => (
                            <div
                              key={`${msg.id}-src-${idx}`}
                              className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-xs space-y-1"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-indigo-700 truncate">
                                  {isMultiDocScope
                                    ? `${src.document_title} • Page ${src.page_number}`
                                    : `Page ${src.page_number}`}
                                </span>
                                <span className="text-[11px] text-slate-500 shrink-0">
                                  Match: {Math.round((src.similarity || 0) * 100)}%
                                </span>
                              </div>
                              <p className="text-slate-600 line-clamp-2">
                                “{src.excerpt}”
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )
          })
        )}

        {sending && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-xs text-slate-500 shadow-sm">
              Retrieving approved passages and generating {modeBadgeLabels[mode]?.toLowerCase() || 'response'}...
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="px-6 py-2.5 bg-red-50 border-t border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-4 bg-white border-t border-slate-200 flex items-center gap-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          disabled={sending}
          placeholder={currentModeConfig.placeholder}
          className="flex-1 px-4 py-2.5 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100"
        />
        <button
          type="submit"
          disabled={isSubmitDisabled}
          className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition cursor-pointer"
        >
          {sending ? 'Working...' : currentModeConfig.buttonLabel}
        </button>
      </form>
    </div>
  )
}

export default AiChatPanel
