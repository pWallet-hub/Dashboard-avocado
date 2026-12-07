import { useState, useRef, useEffect, type ChangeEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { User, Settings, LogOut, ChevronDown, Camera, Menu, ChevronRight, Bell } from 'lucide-react';
import { getUnreadCount } from '../../services/notificationsService';
import SettingsModal from '../Settings/SettingsModal';
import { uploadSingle } from '../../services/uploadService';
import { cachedPicture, saveProfilePicture, PICTURE_EVENT } from '../Profile/profilePicture';
import { errorMessage } from '../../utils/errorMessage';
import { findActiveLink, normalizeRole, ROLE_LABELS, homeRouteFor, type NavRole } from './navConfig';
import './TopBar.css';

const ACCEPTED_IMAGES = ['image/jpeg', 'image/png', 'image/webp'];

const PROFILE_ROUTES: Partial<Record<string, string>> = {
  admin: '/dashboard/admin/profile',
  agent: '/dashboard/agent/profile',
  farmer: '/dashboard/farmer/profile',
  'shop-manager': '/dashboard/shop-manager/profile',
};

/** The signed-in user as Layout builds it from localStorage; full_name/profile when a full record is passed. */
export interface TopBarUser {
  name?: string;
  full_name?: string;
  email?: string | null;
  role?: string | null;
  profile?: { picture?: string | null } | null;
}

export interface TopBarProps {
  onLogout?: () => void;
  user?: TopBarUser | null;
  onOpenMobileNav?: () => void;
}

const TopBar = ({ onLogout, user, onOpenMobileNav }: TopBarProps) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [profilePicture, setProfilePicture] = useState<string | null>(
    () => user?.profile?.picture || cachedPicture(user?.email)
  );
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const role = normalizeRole(user?.role || localStorage.getItem('role'));
  const active = findActiveLink(role, location.pathname);
  const pageTitle = active?.link.text || 'Dashboard';
  const displayName = user?.full_name || user?.name || 'N/A';

  // Follow picture changes made on the profile pages (or here).
  useEffect(() => {
    const onChange = (e: Event) => setProfilePicture((e as CustomEvent<string | null>).detail || null);
    window.addEventListener(PICTURE_EVENT, onChange);
    return () => window.removeEventListener(PICTURE_EVENT, onChange);
  }, []);

  // Close the menu on outside click / Escape.
  useEffect(() => {
    if (!showProfileMenu) return undefined;
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowProfileMenu(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setShowProfileMenu(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [showProfileMenu]);

  // Same flow as ProfilePictureUploader: upload to /api/upload, then store the URL on the profile.
  const handleProfilePictureUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!ACCEPTED_IMAGES.includes(file.type)) {
      setUploadError('Please choose a JPEG, PNG or WEBP image');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Image must be smaller than 5 MB');
      return;
    }
    setIsUploading(true);
    setUploadError(null);
    try {
      const res = await uploadSingle(file);
      const url = res?.data?.url;
      if (!url) throw new Error('Upload did not return a file URL');
      await saveProfilePicture(url, role);
      setProfilePicture(url);
    } catch (err) {
      setUploadError(errorMessage(err, 'Failed to upload image'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleNavigateProfile = () => {
    setShowProfileMenu(false);
    navigate(PROFILE_ROUTES[role ?? ''] || '/dashboard');
  };

  const menuItem =
    'flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 focus:outline-none focus-visible:bg-slate-100';

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white/90 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        onClick={onOpenMobileNav}
        className="-ml-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
        aria-label="Open menu"
      >
        <Menu className="h-5 w-5" />
      </button>

      {/* Title + breadcrumb */}
      <div className="min-w-0 flex-1">
        <nav aria-label="Breadcrumb" className="hidden items-center gap-1 text-xs text-slate-500 sm:flex">
          <button type="button" onClick={() => navigate(homeRouteFor(role))} className="hover:text-slate-700">
            {ROLE_LABELS[role as NavRole] || 'Dashboard'}
          </button>
          {active?.section && (
            <>
              <ChevronRight className="h-3 w-3" />
              <span>{active.section}</span>
            </>
          )}
        </nav>
        <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">{pageTitle}</h1>
      </div>

      {/* Notifications */}
      <NotificationBell onOpen={() => navigate('/dashboard/notifications')} pathname={location.pathname} />

      {/* User menu */}
      <div className="relative" ref={menuRef}>
        <button
          type="button"
          onClick={() => setShowProfileMenu((v) => !v)}
          className="flex items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-slate-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          aria-haspopup="menu"
          aria-expanded={showProfileMenu}
        >
          {profilePicture ? (
            <img src={profilePicture} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-200" />
          ) : (
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-sm font-semibold uppercase text-brand-800">
              {displayName.charAt(0)}
            </span>
          )}
          <span className="hidden max-w-[12rem] truncate text-sm font-medium text-slate-700 md:block">{displayName}</span>
          <ChevronDown className="hidden h-4 w-4 text-slate-400 md:block" />
        </button>

        {showProfileMenu && (
          <div role="menu" className="absolute right-0 mt-2 w-60 origin-top-right rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
            <div className="px-3 py-2">
              <p className="truncate text-sm font-medium text-slate-900">{displayName}</p>
              <p className="truncate text-xs text-slate-500">{ROLE_LABELS[role as NavRole] || role}</p>
            </div>
            <div className="my-1 border-t border-slate-100" />
            <button role="menuitem" onClick={() => fileInputRef.current?.click()} className={menuItem} disabled={isUploading}>
              <Camera className="h-4 w-4 text-slate-400" />
              {isUploading ? 'Uploading…' : 'Upload photo'}
            </button>
            <input ref={fileInputRef} type="file" accept={ACCEPTED_IMAGES.join(',')} onChange={handleProfilePictureUpload} className="hidden" />
            {uploadError && <p className="px-3 py-1 text-xs text-rose-600">{uploadError}</p>}
            <button role="menuitem" onClick={handleNavigateProfile} className={menuItem}>
              <User className="h-4 w-4 text-slate-400" />
              Profile
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setShowSettings(true);
                setShowProfileMenu(false);
              }}
              className={menuItem}
            >
              <Settings className="h-4 w-4 text-slate-400" />
              Settings
            </button>
            <div className="my-1 border-t border-slate-100" />
            <button role="menuitem" onClick={onLogout} className={`${menuItem} text-rose-600 hover:bg-rose-50`}>
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        )}
      </div>

      <SettingsModal user={user} isOpen={showSettings} onClose={() => setShowSettings(false)} />
    </header>
  );
};

export default TopBar;


/** Bell with unread count; refreshes on navigation and every 60 s while the tab is visible. */
function NotificationBell({ onOpen, pathname }: { onOpen: () => void; pathname: string }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      getUnreadCount()
        .then((d) => { if (!cancelled) setCount(Number(d?.count) || 0); })
        .catch(() => {});
    };
    refresh();
    const t = setInterval(refresh, 60000);
    return () => { cancelled = true; clearInterval(t); };
  }, [pathname]);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative rounded-full p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      aria-label={count ? `Notifications, ${count} unread` : 'Notifications'}
    >
      <Bell className="h-5 w-5" />
      {count > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-semibold text-white">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </button>
  );
}
