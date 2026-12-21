import { useEffect, useState } from 'react'
import Navbar from '../components/Navbar'
import { useAuth } from '../context/AuthContext'
import {
  createSubject,
  deleteDocument,
  deleteSubject,
  getAllUsers,
  getDocuments,
  getDocumentViewUrl,
  getSubjects,
  indexDocument,
  reviewDocument,
  updateUserRole,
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

function AdminDashboard() {
  const { token, profile } = useAuth()
  const [activeTab, setActiveTab] = useState('approvals')

  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const [documents, setDocuments] = useState([])
  const [subjects, setSubjects] = useState([])
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)

  const [statusFilter, setStatusFilter] = useState('all')
  const [rejectingDocId, setRejectingDocId] = useState(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [indexingDocId, setIndexingDocId] = useState(null)

  const [subjectCode, setSubjectCode] = useState('')
  const [subjectName, setSubjectName] = useState('')
  const [subjectDesc, setSubjectDesc] = useState('')
  const [creatingSubject, setCreatingSubject] = useState(false)

  async function loadAllData() {
    setLoading(true)
    setError('')
    try {
      const [docsData, subjectsData, usersData] = await Promise.all([
        getDocuments(token),
        getSubjects(token),
        getAllUsers(token),
      ])
      setDocuments(docsData)
      setSubjects(subjectsData)
      setUsers(usersData)
    } catch (err) {
      setError(err.message || 'Failed to load admin data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (token) {
      loadAllData()
    }
  }, [token])

  function clearFeedback() {
    setMessage('')
    setError('')
  }

  async function handleViewPdf(docId) {
    clearFeedback()
    try {
      const data = await getDocumentViewUrl(token, docId)
      window.open(data.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(err.message || 'Could not open PDF.')
    }
  }

  async function handleApprove(docId) {
    clearFeedback()
    try {
      const updated = await reviewDocument(token, docId, { status: 'approved' })
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)))
      setMessage(
        updated.is_indexed
          ? `Approved and AI-indexed "${updated.title}".`
          : `Approved "${updated.title}". Click "Re-index AI" if indexing did not complete.`
      )
    } catch (err) {
      setError(err.message || 'Failed to approve document.')
    }
  }

  async function handleReindex(docId) {
    clearFeedback()
    setIndexingDocId(docId)
    try {
      const res = await indexDocument(token, docId)
      setDocuments((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, is_indexed: true } : d))
      )
      setMessage(
        `Indexed "${res.title}" (${res.pages_extracted} pages, ${res.chunks_created} chunks).`
      )
    } catch (err) {
      setError(err.message || 'Failed to index document.')
    } finally {
      setIndexingDocId(null)
    }
  }

  async function handleConfirmReject(docId) {
    clearFeedback()
    if (!rejectionReason.trim()) {
      setError('Please enter a reason for rejecting this document.')
      return
    }
    try {
      const updated = await reviewDocument(token, docId, {
        status: 'rejected',
        rejectionReason: rejectionReason.trim(),
      })
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)))
      setRejectingDocId(null)
      setRejectionReason('')
      setMessage(`Rejected "${updated.title}".`)
    } catch (err) {
      setError(err.message || 'Failed to reject document.')
    }
  }

  async function handleDeleteDocument(docId, title) {
    clearFeedback()
    if (!window.confirm(`Delete "${title}" permanently?`)) return
    try {
      await deleteDocument(token, docId)
      setDocuments((prev) => prev.filter((d) => d.id !== docId))
      setMessage(`Deleted "${title}".`)
    } catch (err) {
      setError(err.message || 'Failed to delete document.')
    }
  }

  async function handleCreateSubject(e) {
    e.preventDefault()
    clearFeedback()
    setCreatingSubject(true)
    try {
      const created = await createSubject(token, {
        code: subjectCode,
        name: subjectName,
        description: subjectDesc,
      })
      setSubjects((prev) =>
        [...prev, created].sort((a, b) => a.code.localeCompare(b.code))
      )
      setSubjectCode('')
      setSubjectName('')
      setSubjectDesc('')
      setMessage(`Created subject ${created.code} - ${created.name}.`)
    } catch (err) {
      setError(err.message || 'Failed to create subject.')
    } finally {
      setCreatingSubject(false)
    }
  }

  async function handleDeleteSubject(subjectId, code) {
    clearFeedback()
    if (!window.confirm(`Delete subject "${code}"?`)) return
    try {
      await deleteSubject(token, subjectId)
      setSubjects((prev) => prev.filter((s) => s.id !== subjectId))
      setMessage(`Deleted subject ${code}.`)
    } catch (err) {
      setError(err.message || 'Failed to delete subject.')
    }
  }

  async function handleRoleChange(userId, newRole) {
    clearFeedback()
    try {
      const updated = await updateUserRole(token, userId, newRole)
      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? { ...u, role: updated.role } : u))
      )
      setMessage(`Updated ${updated.email} to ${updated.role}.`)
    } catch (err) {
      setError(err.message || 'Failed to update role.')
    }
  }

  const pendingCount = documents.filter((d) => d.status === 'pending').length
  const filteredDocs =
    statusFilter === 'all'
      ? documents
      : documents.filter((d) => d.status === statusFilter)

  return (
    <div className="min-h-screen bg-slate-100">
      <Navbar />
      <main className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        {/* Header & Navigation Tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Admin Dashboard</h2>
              <p className="mt-1 text-sm text-slate-600">
                Review academic materials, manage AI indexing, organize subjects, and assign user roles.
              </p>
            </div>
            <button
              onClick={loadAllData}
              className="px-3.5 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
            >
              Refresh All
            </button>
          </div>

          <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
            <button
              onClick={() => {
                clearFeedback()
                setActiveTab('approvals')
              }}
              className={`px-4 py-2 text-sm font-medium rounded-xl transition cursor-pointer ${
                activeTab === 'approvals'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Document Approvals
              {pendingCount > 0 && (
                <span className="ml-2 px-2 py-0.5 text-xs rounded-full bg-amber-400 text-slate-900 font-bold">
                  {pendingCount}
                </span>
              )}
            </button>

            <button
              onClick={() => {
                clearFeedback()
                setActiveTab('subjects')
              }}
              className={`px-4 py-2 text-sm font-medium rounded-xl transition cursor-pointer ${
                activeTab === 'subjects'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Subjects ({subjects.length})
            </button>

            <button
              onClick={() => {
                clearFeedback()
                setActiveTab('users')
              }}
              className={`px-4 py-2 text-sm font-medium rounded-xl transition cursor-pointer ${
                activeTab === 'users'
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Users ({users.length})
            </button>
          </div>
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

        {loading ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">
            Loading dashboard data...
          </div>
        ) : (
          <>
            {activeTab === 'approvals' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-base font-bold text-slate-900">
                    Uploaded Academic Documents
                  </h3>
                  <div className="flex gap-2">
                    {['all', 'pending', 'approved', 'rejected'].map((st) => (
                      <button
                        key={st}
                        onClick={() => setStatusFilter(st)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg capitalize cursor-pointer ${
                          statusFilter === st
                            ? 'bg-slate-900 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredDocs.length === 0 ? (
                  <p className="text-sm text-slate-500 py-6 text-center">
                    No documents found for this filter.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {filteredDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="border border-slate-200 rounded-xl p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-4">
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
                              {doc.status === 'approved' && (
                                <span
                                  className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                                    doc.is_indexed
                                      ? 'bg-indigo-50 text-indigo-700'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {doc.is_indexed ? 'AI Indexed' : 'Not Indexed'}
                                </span>
                              )}
                            </div>

                            {doc.description && (
                              <p className="text-sm text-slate-600">
                                {doc.description}
                              </p>
                            )}

                            <p className="text-xs text-slate-500">
                              Subject: {doc.subject_name} • Uploaded by:{' '}
                              {doc.uploader_name} • File: {doc.file_name} (
                              {formatFileSize(doc.file_size)})
                            </p>

                            {doc.status === 'rejected' && doc.rejection_reason && (
                              <p className="text-xs text-red-600">
                                Rejection reason: {doc.rejection_reason}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => handleViewPdf(doc.id)}
                              className="px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg cursor-pointer"
                            >
                              View PDF
                            </button>

                            {doc.status === 'approved' && (
                              <button
                                onClick={() => handleReindex(doc.id)}
                                disabled={indexingDocId === doc.id}
                                className="px-3 py-1.5 text-xs font-medium bg-indigo-50 hover:bg-indigo-100 disabled:opacity-60 text-indigo-700 rounded-lg cursor-pointer"
                              >
                                {indexingDocId === doc.id
                                  ? 'Indexing...'
                                  : doc.is_indexed
                                  ? 'Re-index AI'
                                  : 'Index AI'}
                              </button>
                            )}

                            {doc.status !== 'approved' && (
                              <button
                                onClick={() => handleApprove(doc.id)}
                                className="px-3 py-1.5 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg cursor-pointer"
                              >
                                Approve
                              </button>
                            )}

                            {doc.status !== 'rejected' && (
                              <button
                                onClick={() => {
                                  setRejectingDocId(doc.id)
                                  setRejectionReason('')
                                }}
                                className="px-3 py-1.5 text-xs font-medium bg-amber-500 hover:bg-amber-600 text-white rounded-lg cursor-pointer"
                              >
                                Reject
                              </button>
                            )}

                            <button
                              onClick={() => handleDeleteDocument(doc.id, doc.title)}
                              className="px-3 py-1.5 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-700 rounded-lg cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {rejectingDocId === doc.id && (
                          <div className="pt-3 border-t border-slate-100 flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={rejectionReason}
                              onChange={(e) => setRejectionReason(e.target.value)}
                              placeholder="Enter reason for rejection (e.g., blurry scan, wrong subject)..."
                              className="flex-1 min-w-[240px] px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                            />
                            <button
                              onClick={() => handleConfirmReject(doc.id)}
                              className="px-3 py-2 text-xs font-medium bg-red-600 hover:bg-red-700 text-white rounded-lg cursor-pointer"
                            >
                              Confirm Reject
                            </button>
                            <button
                              onClick={() => {
                                setRejectingDocId(null)
                                setRejectionReason('')
                              }}
                              className="px-3 py-2 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'subjects' && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm h-fit">
                  <h3 className="text-base font-bold text-slate-900 mb-4">
                    Add New Subject
                  </h3>
                  <form onSubmit={handleCreateSubject} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject Code
                      </label>
                      <input
                        type="text"
                        required
                        value={subjectCode}
                        onChange={(e) => setSubjectCode(e.target.value)}
                        placeholder="e.g., CS301"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Subject Name
                      </label>
                      <input
                        type="text"
                        required
                        value={subjectName}
                        onChange={(e) => setSubjectName(e.target.value)}
                        placeholder="e.g., Operating Systems"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Description (Optional)
                      </label>
                      <textarea
                        rows="3"
                        value={subjectDesc}
                        onChange={(e) => setSubjectDesc(e.target.value)}
                        placeholder="Brief overview of topics covered..."
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={creatingSubject}
                      className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-medium rounded-xl transition cursor-pointer"
                    >
                      {creatingSubject ? 'Adding...' : 'Add Subject'}
                    </button>
                  </form>
                </div>

                <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                  <h3 className="text-base font-bold text-slate-900 mb-4">
                    Existing Subjects
                  </h3>
                  {subjects.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      No subjects yet. Add your first subject on the left so Faculty can upload PDFs.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {subjects.map((subj) => (
                        <div
                          key={subj.id}
                          className="py-3 flex items-center justify-between gap-4"
                        >
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
                                {subj.code}
                              </span>
                              <span className="text-sm font-semibold text-slate-900">
                                {subj.name}
                              </span>
                            </div>
                            {subj.description && (
                              <p className="text-xs text-slate-500 mt-1">
                                {subj.description}
                              </p>
                            )}
                          </div>
                          <button
                            onClick={() => handleDeleteSubject(subj.id, subj.code)}
                            className="px-3 py-1.5 text-xs font-medium bg-red-50 hover:bg-red-100 text-red-700 rounded-lg cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'users' && (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <h3 className="text-base font-bold text-slate-900 mb-4">
                  Registered Users
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500">
                        <th className="py-3 pr-4">Name</th>
                        <th className="py-3 pr-4">Email</th>
                        <th className="py-3 pr-4">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-3 pr-4 font-medium text-slate-800">
                            {u.full_name || '—'}
                          </td>
                          <td className="py-3 pr-4 text-slate-600">{u.email}</td>
                          <td className="py-3 pr-4">
                            <select
                              value={u.role}
                              disabled={u.id === profile?.id}
                              onChange={(e) => handleRoleChange(u.id, e.target.value)}
                              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 disabled:text-slate-500"
                            >
                              <option value="student">Student</option>
                              <option value="faculty">Faculty</option>
                              <option value="admin">Admin</option>
                            </select>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  )
}

export default AdminDashboard
