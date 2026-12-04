import React from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Link, useLocation, useNavigate } from 'react-router-dom';
import { Home, Disc3, Library, SlidersHorizontal, Search } from 'lucide-react';
import { useLayout } from '@/context/LayoutContext';
import { usePlayer } from '@/context/PlayerContext';
import { PWAInstallButton } from '@/components/PWAInstallButton';
import { triggerHaptic } from '@/utils/feedback';

const NAV_ITEMS = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/categories', icon: Disc3, label: 'Explore' },
  { to: '/my-music', icon: Library, label: 'Library' },
  { to: '/settings', icon: SlidersHorizontal, label: 'Settings' },
];

export const Navigation: React.FC = () => {
  const { navMode } = useLayout();
  const { currentVideo } = usePlayer();
  const location = useLocation();
  const navigate = useNavigate();
  const isNowPlayingPage = location.pathname === '/now-playing';

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  const dynamicChromeStyle: React.CSSProperties = {
    background: currentVideo
      ? 'linear-gradient(180deg, rgba(10, 14, 24, 0.84) 0%, rgba(7, 10, 18, 0.92) 100%)'
      : 'rgba(8, 12, 22, 0.88)',
    borderColor: 'rgba(var(--theme-primary-rgb), 0.22)',
    boxShadow: currentVideo
      ? '0 0 36px rgba(var(--theme-primary-rgb), 0.10), inset 0 1px 0 rgba(255,255,255,0.06)'
      : 'inset 0 1px 0 rgba(255,255,255,0.06)',
  };

  if (navMode === 'sidebar') {
    const sidebarNode = (
      <aside
        aria-label="Primary navigation"
        style={dynamicChromeStyle}
        className={`${isNowPlayingPage ? 'hidden md:flex' : 'flex'} fixed top-0 left-0 bottom-0 z-40 w-16 md:w-56 backdrop-blur-2xl border-r flex-col justify-between py-4 px-2 md:px-3 safe-pad-top safe-pad-bottom chrome-fixed-bar transition-all duration-700`}
      >
        <div className="space-y-6">
          <Link
            to="/"
            onClick={() => triggerHaptic('light')}
            className="flex items-center justify-center md:justify-start gap-2.5 px-1 md:px-2 py-1 min-h-[44px]"
          >
            <img
              src="/7kmusic.png"
              alt="7K Music"
              className="w-9 h-9 rounded-xl object-cover shadow-md shrink-0 transition-all duration-700"
              style={{ boxShadow: '0 0 0 1px rgba(var(--theme-primary-rgb), 0.35)' }}
            />
            <span className="hidden md:inline font-semibold text-base text-white tracking-tight whitespace-nowrap shrink-0">
              7K Music
            </span>
          </Link>

          <nav className="flex flex-col gap-1.5">
            {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
              <NavLink
                key={to}
                to={to}
                title={label}
                aria-label={label}
                onClick={() => triggerHaptic('light')}
                className={({ isActive }) =>
                  `flex items-center justify-center md:justify-start gap-3 px-2 md:px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-all duration-200 whitespace-nowrap shrink-0 active:scale-[0.97] ${
                    isActive
                      ? 'text-white border'
                      : 'text-white/60 hover:text-white hover:bg-white/[0.06] border border-transparent'
                  }`
                }
                style={({ isActive }) =>
                  isActive
                    ? {
                        backgroundColor: 'rgba(var(--theme-primary-rgb), 0.18)',
                        borderColor: 'rgba(var(--theme-primary-rgb), 0.36)',
                        color: '#ffffff',
                      }
                    : undefined
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className="w-5 h-5 shrink-0 transition-colors duration-500"
                      style={{ color: isActive ? 'var(--theme-primary)' : undefined }}
                      strokeWidth={isActive ? 2.25 : 1.75}
                    />
                    <span className="hidden md:inline">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col items-center md:items-stretch gap-2 pt-3 border-t border-white/10">
          <div className="md:hidden">
            <PWAInstallButton compact />
          </div>
          <div className="hidden md:block">
            <PWAInstallButton fullWidth />
          </div>
        </div>
      </aside>
    );
    return portalTarget ? createPortal(sidebarNode, portalTarget) : sidebarNode;
  }

  const desktopHeader = (
    <header
      style={dynamicChromeStyle}
      className="hidden md:block fixed top-0 left-0 right-0 z-40 backdrop-blur-2xl border-b safe-pad-top chrome-fixed-bar transition-all duration-700"
    >
      <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Brand Wordmark */}
        <Link
          to="/"
          onClick={() => triggerHaptic('light')}
          className="flex items-center gap-2.5 whitespace-nowrap shrink-0 group"
        >
          <img
            src="/7kmusic.png"
            alt="7K Music"
            className="w-9 h-9 rounded-xl object-cover shadow-md shrink-0 transition-transform duration-200 group-hover:scale-105"
            style={{ boxShadow: '0 0 0 1px rgba(var(--theme-primary-rgb), 0.35)' }}
          />
          <span className="font-semibold text-base text-white tracking-tight whitespace-nowrap shrink-0">
            7K Music
          </span>
        </Link>

        {/* Zone 2: 4 Clean Navigation Links */}
        <nav className="flex items-center gap-8" aria-label="Primary navigation">
          {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
            <NavLink
              key={to}
              to={to}
              onClick={() => triggerHaptic('light')}
              className={({ isActive }) =>
                `relative py-2 inline-flex items-center gap-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  isActive ? 'text-white' : 'text-white/60 hover:text-white'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className="w-4 h-4 transition-colors duration-500"
                    style={{ color: isActive ? 'var(--theme-primary)' : undefined }}
                    strokeWidth={isActive ? 2.25 : 1.75}
                  />
                  <span>{label}</span>
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute left-0 right-0 bottom-0 h-[2px] rounded-full transition-colors duration-500"
                      style={{ backgroundColor: 'var(--theme-primary)' }}
                    />
                  )}
                </>
              )}
            </NavLink>
          ))}
        </nav>

        {/* Zone 3: Single Primary Action */}
        <div className="flex items-center justify-end gap-2.5 shrink-0 min-w-[116px]">
          <PWAInstallButton />
          <button
            type="button"
            onClick={() => {
              triggerHaptic('light');
              navigate('/?focus=search');
              window.dispatchEvent(new CustomEvent('7k-focus-home-search'));
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.06] hover:bg-white/[0.12] px-3.5 py-2 text-xs font-medium text-white/90 transition-all active:scale-95 whitespace-nowrap shrink-0"
          >
            <Search className="w-3.5 h-3.5" style={{ color: 'var(--theme-primary)' }} />
            <span>Search</span>
          </button>
        </div>
      </div>
    </header>
  );

  const mobileBottomNav = isNowPlayingPage ? null : (
    <nav
      aria-label="Mobile navigation"
      style={dynamicChromeStyle}
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-2xl border-t safe-pad-bottom chrome-fixed-bar transition-all duration-700"
    >
      <div className="grid grid-cols-4 h-[60px] items-center px-2">
        {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            onClick={() => triggerHaptic('light')}
            className={({ isActive }) =>
              `relative flex flex-col items-center justify-center min-h-[44px] py-1 rounded-xl transition-all duration-200 active:scale-95 whitespace-nowrap ${
                isActive ? 'text-white' : 'text-white/55 hover:text-white/85'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className="inline-flex items-center justify-center px-3 py-1 rounded-full transition-all duration-500"
                  style={{
                    backgroundColor: isActive
                      ? 'rgba(var(--theme-primary-rgb), 0.18)'
                      : 'transparent',
                  }}
                >
                  <Icon
                    className="w-[21px] h-[21px] transition-colors duration-500"
                    style={{ color: isActive ? 'var(--theme-primary)' : undefined }}
                    strokeWidth={isActive ? 2.3 : 1.75}
                  />
                </span>
                <span
                  className="text-[10px] font-semibold tracking-tight mt-0.5 leading-none transition-colors duration-500"
                  style={{ color: isActive ? 'var(--theme-primary)' : undefined }}
                >
                  {label}
                </span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  );

  if (portalTarget) {
    return (
      <>
        {createPortal(desktopHeader, portalTarget)}
        {mobileBottomNav ? createPortal(mobileBottomNav, portalTarget) : null}
      </>
    );
  }

  return (
    <>
      {desktopHeader}
      {mobileBottomNav}
    </>
  );
};
