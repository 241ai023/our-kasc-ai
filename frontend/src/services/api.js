const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000'

async function apiRequest(
  path,
  { method = 'GET', token = null, body = null, isFormData = false } = {}
) {
  const headers = {}

  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }

  // Only set JSON Content-Type when NOT sending FormData
  if (body !== null && !isFormData) {
    headers['Content-Type'] = 'application/json'
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body === null ? null : isFormData ? body : JSON.stringify(body),
  })

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    throw new Error(
      data?.detail || `Request failed with status ${response.status}`
    )
  }

  return data
}

// --- Health & Auth ---
export function checkBackendHealth() {
  return apiRequest('/health')
}

export function getMyProfile(token) {
  return apiRequest('/api/auth/me', { token })
}

export function getAllUsers(token) {
  return apiRequest('/api/auth/users', { token })
}

export function updateUserRole(token, userId, role) {
  return apiRequest(`/api/auth/users/${userId}/role`, {
    method: 'PATCH',
    token,
    body: { role },
  })
}

// --- Subjects ---
export function getSubjects(token) {
  return apiRequest('/api/subjects', { token })
}

export function createSubject(token, { name, code, description }) {
  return apiRequest('/api/subjects', {
    method: 'POST',
    token,
    body: { name, code, description },
  })
}

export function deleteSubject(token, subjectId) {
  return apiRequest(`/api/subjects/${subjectId}`, {
    method: 'DELETE',
    token,
  })
}

// --- Documents ---
export function getDocuments(token, { subjectId = '', status = '' } = {}) {
  const params = new URLSearchParams()
  if (subjectId) params.append('subject_id', subjectId)
  if (status) params.append('status', status)

  const queryString = params.toString()
  const path = queryString ? `/api/documents?${queryString}` : '/api/documents'
  return apiRequest(path, { token })
}

export function uploadDocument(token, { title, description, subjectId, file }) {
  const formData = new FormData()
  formData.append('title', title)
  formData.append('description', description || '')
  formData.append('subject_id', subjectId)
  formData.append('file', file)

  return apiRequest('/api/documents/upload', {
    method: 'POST',
    token,
    body: formData,
    isFormData: true,
  })
}

export function reviewDocument(
  token,
  documentId,
  { status, rejectionReason = null }
) {
  return apiRequest(`/api/documents/${documentId}/review`, {
    method: 'PATCH',
    token,
    body: {
      status,
      rejection_reason: rejectionReason,
    },
  })
}

export function indexDocument(token, documentId) {
  return apiRequest(`/api/documents/${documentId}/index`, {
    method: 'POST',
    token,
  })
}

export function getDocumentViewUrl(token, documentId) {
  return apiRequest(`/api/documents/${documentId}/view-url`, { token })
}

export function deleteDocument(token, documentId) {
  return apiRequest(`/api/documents/${documentId}`, {
    method: 'DELETE',
    token,
  })
}

// --- AI Learning Assistant (RAG + Learning Modes) ---
export function askAiQuestion(
  token,
  {
    mode = 'qa',
    question = '',
    documentId = null,
    subjectId = null,
    targetLanguage = null,
    topK = 5,
  }
) {
  return apiRequest('/api/ai/ask', {
    method: 'POST',
    token,
    body: {
      mode,
      question,
      document_id: documentId || null,
      subject_id: subjectId || null,
      target_language: targetLanguage || null,
      top_k: topK,
    },
  })
}

export function getChatHistory(token, { documentId = '', subjectId = '' } = {}) {
  const params = new URLSearchParams()
  if (documentId) params.append('document_id', documentId)
  if (subjectId) params.append('subject_id', subjectId)

  const queryString = params.toString()
  const path = queryString ? `/api/ai/history?${queryString}` : '/api/ai/history'
  return apiRequest(path, { token })
}
