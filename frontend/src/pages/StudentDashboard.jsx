import { useEffect, useState } from 'react'
import Navbar from '../components/Navbar'
import AiChatPanel from '../components/AiChatPanel'
import { useAuth } from '../context/AuthContext'
import {
  getDocuments,
  getDocumentViewUrl,
  getSubjects,
} from '../services/api'

function formatFileSize(bytes) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function StudentDashboard() {
  const { token, profile } = useAuth()
  const [subjects, setSubjects] = useState([])
  const [documents, setDocuments] = useState([])
  const [selectedSubject, setSelectedSubject] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [chatScope, setChatScope] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadLibrary() {
    setLoading(true)
    setError('')
    try {
      const [subjectsData, docsData] = await Promise.all([
        getSubjects(token),
        getDocuments(token),
      ])
      setSubjects(subjectsData)
      setDocuments(docsData)
    } catch (err) {
      setError(err.message || 'Failed to load approved materials.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) {
      loadLibrary()
    }
  }, [token])

  async function handleViewPdf(docId) {
    setError('')
    try {
      const data = await getDocumentViewUrl(token, docId)
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err.message || 'Could not open PDF.')
    }
  }

  function openDocumentChat(doc) {
    setChatScope({
      documentId: doc.id,
      subjectId: doc.subject_id,
      badge: doc.subject_code,
      title: doc.title,
      subtitle: 'Grounded Q&A, simplification, summaries, definitions, and translations for this PDF.',
    })
  }

  function openSubjectWideChat() {
    const subj = subjects.find((s) => s.id === selectedSubject)
    setChatScope({
      documentId: null,
      subjectId: subj ? subj.id : null,
      badge: subj ? subj.code : 'ALL SUBJECTS',
      title: subj ? `${subj.name} — All Approved Notes` : 'All Approved Academic Materials',
      subtitle: 'Searches across all approved, indexed PDFs in this scope with document & page citations.',
    })
  }

  const filteredDocs = documents.filter((doc) => {
    const matchesSubject =
      !selectedSubject || doc.subject_id === selectedSubject
    const query = searchQuery.trim().toLowerCase()
    const matchesSearch =
      !query ||
      doc.title.toLowerCase().includes(query) ||
      doc.description.toLowerCase().includes(query) ||
      doc.subject_name.toLowerCase().includes(query) ||
      doc.subject_code.toLowerCase().includes(query)

    return matchesSubject && matchesSearch
  })

  const hasAnyIndexedDocs = filteredDocs.some((d) => d.is_indexed)

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />
      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              Welcome, {profile?.full_name || 'Student'}
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Browse approved course materials and study with the document-grounded AI Assistant.
            </p>
          </div>
          <button
            onClick={loadLibrary}
            className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
          >
            Refresh Library
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* Active AI Chat Panel */}
        {chatScope && (
          <AiChatPanel
            token={token}
            chatScope={chatScope}
            onClose={() => setChatScope(null)}
          />
        )}

        {/* Filter, Search & Subject-Wide AI Bar */}
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
          <select
            value={selectedSubject}
            onChange={(e) => setSelectedSubject(e.target.value)}
            className="px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} — {s.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, topic, or subject..."
            className="flex-1 min-w-[220px] px-3.5 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />

          <button
            onClick={openSubjectWideChat}
            disabled={!hasAnyIndexedDocs}
            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-semibold rounded-xl transition cursor-pointer disabled:cursor-not-allowed"
          >
            {selectedSubject ? 'Ask AI Across Subject' : 'Ask AI Across All Notes'}
          </button>
        </div>

        {/* Approved Materials Grid */}
        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading approved materials...
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            No approved academic materials available yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filteredDocs.map((doc) => {
              const isSelected = chatScope?.documentId === doc.id
              return (
                <div
                  key={doc.id}
                  className={`bg-white rounded-2xl border p-5 shadow-sm flex flex-col justify-between gap-4 transition ${
                    isSelected
                      ? 'border-indigo-500 ring-2 ring-indigo-100'
                      : 'border-slate-200'
                  }`}
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-700">
                        {doc.subject_code}
                      </span>
                      <div className="flex items-center gap-2">
                        {doc.is_indexed && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
                            AI Ready
                          </span>
                        )}
                        <span className="text-xs text-slate-400">
                          {formatFileSize(doc.file_size)}
                        </span>
                      </div>
                    </div>

                    <h3 className="text-base font-bold text-slate-900">
                      {doc.title}
                    </h3>

                    <p className="text-xs font-medium text-slate-500">
                      {doc.subject_name}
                    </p>

                    {doc.description && (
                      <p className="text-sm text-slate-600 line-clamp-3">
                        {doc.description}
                      </p>
                    )}

                    <p className="text-xs text-slate-400 pt-1">
                      Uploaded by {doc.uploader_name}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 pt-3 border-t border-slate-100">
                    <button
                      onClick={() => handleViewPdf(doc.id)}
                      className="flex-1 py-2 px-3 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-medium rounded-xl transition cursor-pointer"
                    >
                      View PDF
                    </button>
                    <button
                      onClick={() => openDocumentChat(doc)}
                      disabled={!doc.is_indexed}
                      title={
                        doc.is_indexed
                          ? 'Open AI Learning Assistant for this PDF'
                          : 'Waiting for Admin indexing'
                      }
                      className="flex-1 py-2 px-3 bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 text-white text-xs font-medium rounded-xl transition cursor-pointer disabled:cursor-not-allowed"
                    >
                      {isSelected ? 'Chat Open' : 'Ask AI'}
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </main>
    </div>
  )
}

export default StudentDashboard
