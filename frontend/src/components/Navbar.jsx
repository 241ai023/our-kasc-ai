import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'

const roleBadgeStyles = {
  student: 'bg-blue-100 text-blue-800',
  faculty: 'bg-purple-100 text-purple-800',
  admin: 'bg-amber-100 text-amber-800',
}

function Navbar() {
  const { profile, signOut } = useAuth()
  const navigate = useNavigate()

  async function handleLogout() {
    await signOut()
    navigate('/login')
  }

  return (
    <header className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">OUR KASC AI</h1>
          <p className="text-xs text-slate-500">Smart Academic Learning Assistant</p>
        </div>

        {profile && (
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-sm font-semibold text-slate-800">
                {profile.full_name || profile.email}
              </p>
              <span
                className={`inline-block text-xs font-semibold uppercase px-2 py-0.5 rounded-full ${
                  roleBadgeStyles[profile.role] || 'bg-slate-100 text-slate-700'
                }`}
              >
                {profile.role}
              </span>
            </div>

            <button
              onClick={handleLogout}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
            >
              Logout
            </button>
          </div>
        )}
      </div>
    </header>
  )
}

export default Navbar
