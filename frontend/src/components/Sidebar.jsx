import { NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';

const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: HomeIcon },
  { to: '/translate', label: 'Translate',  icon: PenIcon },
  { to: '/consent', label: 'Consent & Data', icon: ConsentIcon },
];

const ADMIN_NAV = [
  { to: '/admin', label: 'Admin Panel', icon: ShieldIcon },
];

export default function Sidebar({ compact = false }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/');
  };

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors
     ${isActive
       ? 'bg-liberia-red text-white'
       : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'}`;

  return (
    <aside className={`${compact ? 'w-20' : 'w-56'} flex-shrink-0 flex flex-col bg-white border-r border-gray-200 min-h-screen sticky top-0 h-screen transition-[width]`}>
      {/* Logo */}
      <a href="/" className={`flex items-center border-b border-gray-100 hover:opacity-80 transition-opacity bg-gray-50 ${compact ? 'justify-center px-2 py-4' : 'px-4 py-3'}`}>
        {compact ? <span className="w-10 h-10 rounded-full bg-liberia-red text-white grid place-items-center text-sm font-black">LL</span> : <img src="/logo_white.svg" alt="LibLingua" className="h-12 w-auto max-w-full object-contain" />}
      </a>

      {/* Nav */}
      <nav className={`flex-1 py-4 space-y-1 ${compact ? 'px-2' : 'px-3'}`}>
        {NAV.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} className={({ isActive }) => `${linkClass({ isActive })} ${compact ? 'justify-center !px-2' : ''}`} end title={compact ? label : undefined}>
            <Icon className="w-4 h-4 flex-shrink-0" />
            {!compact && label}
          </NavLink>
        ))}

        {/* Same rule as ProtectedRoute's adminOnly guard, so researchers and
            governance signers can reach the Admin Panel they are allowed into. */}
        {(user?.is_admin || ['SUPER_ADMIN', 'ADMIN', 'RESEARCHER', 'MODERATOR', 'ANALYST'].includes(user?.role)) && (
          <>
            <div className={`pt-3 pb-1 px-1 ${compact ? 'hidden' : ''}`}>
              <p className="text-[10px] font-semibold uppercase tracking-widest text-gray-400">Admin</p>
            </div>
            {ADMIN_NAV.map(({ to, label, icon: Icon }) => (
              <NavLink key={to} to={to} className={({ isActive }) => `${linkClass({ isActive })} ${compact ? 'justify-center !px-2' : ''}`} title={compact ? label : undefined}>
                <Icon className="w-4 h-4 flex-shrink-0" />
                {!compact && label}
              </NavLink>
            ))}
          </>
        )}
      </nav>

      {/* User footer */}
      <div className={`${compact ? 'px-2' : 'px-3'} py-4 border-t border-gray-100`}>
        <div className={`flex items-center gap-2 mb-3 px-1 ${compact ? 'justify-center' : ''}`}>
          <div className="w-7 h-7 rounded-full bg-liberia-red text-white flex items-center justify-center text-xs font-bold flex-shrink-0">
            {user?.name?.charAt(0).toUpperCase()}
          </div>
          <div className={`min-w-0 ${compact ? 'hidden' : ''}`}>
            <p className="text-xs font-semibold text-gray-800 truncate">{user?.name}</p>
            <p className="text-[10px] text-gray-400 truncate">{user?.email}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className={`w-full text-left flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-red-600 hover:bg-red-50 transition-colors font-medium ${compact ? 'justify-center !px-2' : ''}`}
          title={compact ? 'Logout' : undefined}
        >
          <LogoutIcon className="w-4 h-4" />
          {!compact && 'Logout'}
        </button>
      </div>
    </aside>
  );
}

// Minimal inline SVG icons (no external icon lib dependency)
function HomeIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  );
}

function PenIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
  );
}

function ShieldIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
    </svg>
  );
}

function ConsentIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m-8-6h10a2 2 0 012 2v14H5V6a2 2 0 012-2z" />
    </svg>
  );
}

function LogoutIcon({ className }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
        d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
    </svg>
  );
}
