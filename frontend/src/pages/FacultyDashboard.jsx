import { useEffect, useRef, useState } from 'react'
import Navbar from '../components/Navbar'
import { useAuth } from '../context/AuthContext'
import {
  deleteDocument,
  getDocuments,
  getDocumentViewUrl,
  getSubjects,
  uploadDocument,
} from '../services/api'

const statusBadgeStyles = {
  pending: 'bg-amber-100 text-amber-800',
  approved: 'bg-emerald-100 text-emerald-800',
  rejected: 'bg-red-100 text-red-800',
}

function formatFileSize(bytes) {
  if (!bytes) return '0 KB'
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function FacultyDashboard() {
  const { token, profile } = useAuth()
  const fileInputRef = useRef(null)

  const [subjects, setSubjects] = useState([])
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)

  // Upload form state
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [file, setFile] = useState(null)
  const [uploading, setUploading] = useState(false)

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const [subjectsData, docsData] = await Promise.all([
        getSubjects(token),
        getDocuments(token),
      ])
      setSubjects(subjectsData)
      setDocuments(docsData)
      if (subjectsData.length > 0 && !subjectId) {
        setSubjectId(subjectsData[0].id)
      }
    } catch (err) {
      setError(err.message || 'Failed to load faculty dashboard.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) {
      loadData()
    }
  }, [token])

  async function handleUpload(e) {
    e.preventDefault()
    setMessage('')
    setError('')

    if (!subjectId) {
      setError('Please select a subject first.')
      return
    }
    if (!file) {
      setError('Please choose a PDF file to upload.')
      return
    }

    setUploading(true)
    try {
      const uploaded = await uploadDocument(token, {
        title,
        description,
        subjectId,
        file,
      })
      setDocuments((prev) => [uploaded, ...prev])
      setTitle('')
      setDescription('')
      setFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      setMessage(
        `Uploaded "${uploaded.title}". It is now pending Admin approval.`
      )
    } catch (err) {
      setError(err.message || 'Upload failed.')
    } finally {
      setUploading(false)
    }
  }

  async function handleViewPdf(docId) {
    setError('')
    try {
      const data = await getDocumentViewUrl(token, docId)
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err.message || 'Could not open PDF.')
    }
  }

  async function handleDelete(docId, docTitle) {
    setMessage('')
    setError('')
    if (!window.confirm(`Delete "${docTitle}"?`)) return
    try {
      await deleteDocument(token, docId)
      setDocuments((prev) => prev.filter((d) => d.id !== docId))
      setMessage(`Deleted "${docTitle}".`)
    } catch (err) {
      setError(err.message || 'Failed to delete document.')
    }
  }

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />
      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-xl font-bold text-slate-900">
            Welcome, {profile?.full_name || 'Faculty'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Upload course PDFs and track Administrator approval status.
          </p>
        </div>

        {message && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
            {message}
          </div>
        )}
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Upload Form */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm h-fit">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              Upload Academic PDF
            </h3>

            {subjects.length === 0 && !loading ? (
              <p className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                No subjects exist yet. Ask an Administrator to create at least one subject first.
              </p>
            ) : (
              <form onSubmit={handleUpload} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Subject
                  </label>
                  <select
                    required
                    value={subjectId}
                    onChange={(e) => setSubjectId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.code} — {s.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Document Title
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Unit 1 - Process Scheduling Notes"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Description (Optional)
                  </label>
                  <textarea
                    rows="3"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Key topics covered in this PDF..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    PDF File (Max 20 MB)
                  </label>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    required
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                    className="w-full text-xs text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-indigo-50 file:text-indigo-700 hover:file:bg-indigo-100"
                  />
                </div>

                <button
                  type="submit"
                  disabled={uploading || subjects.length === 0}
                  className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition cursor-pointer"
                >
                  {uploading ? 'Uploading PDF...' : 'Upload Material'}
                </button>
              </form>
            )}
          </div>

          {/* Faculty's Uploaded Materials */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-slate-900">
                My Uploaded Materials ({documents.length})
              </h3>
              <button
                onClick={loadData}
                className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
              >
                Refresh
              </button>
            </div>

            {loading ? (
              <p className="text-sm text-slate-500">Loading your uploads...</p>
            ) : documents.length === 0 ? (
              <p className="text-sm text-slate-500 py-6 text-center">
                You haven&apos;t uploaded any PDFs yet.
              </p>
            ) : (
              <div className="space-y-3">
                {documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="border border-slate-200 rounded-xl p-4 flex flex-wrap items-start justify-between gap-4"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                          {doc.subject_code}
                        </span>
                        <h4 className="font-semibold text-slate-900">
                          {doc.title}
                        </h4>
                        <span
                          className={`text-xs font-semibold uppercase px-2 py-0.5 rounded-full ${
                            statusBadgeStyles[doc.status]
                          }`}
                        >
                          {doc.status}
                        </span>
                      </div>

                      {doc.description && (
                        <p className="text-sm text-slate-600">{doc.description}</p>
                      )}

                      <p className="text-xs text-slate-500">
                        {doc.file_name} ({formatFileSize(doc.file_size)})
                      </p>

                      {doc.status === 'rejected' && doc.rejection_reason && (
                        <p className="text-xs text-red-600 font-medium">
                          Admin feedback: {doc.rejection_reason}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleViewPdf(doc.id)}
                        className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                      >
                        View PDF
                      </button>
                      <button
                        onClick={() => handleDelete(doc.id, doc.title)}
                        className="px-3 py-1.5 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-700 rounded-lg cursor-pointer"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}

export default FacultyDashboard
