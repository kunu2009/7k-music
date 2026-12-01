import React from 'react';
import { createPortal } from 'react-dom';
import { NavLink, Link, useLocation } from 'react-router-dom';
import { Home, Search, Library, Compass, Settings } from 'lucide-react';
import { useLayout } from '@/context/LayoutContext';
import { PWAInstallButton } from '@/components/PWAInstallButton';

const NAV_ITEMS = [
  { to: '/', icon: Home, label: 'Home' },
  { to: '/search', icon: Search, label: 'Search' },
  { to: '/my-music', icon: Library, label: 'Library' },
  { to: '/categories', icon: Compass, label: 'Explore' },
  { to: '/settings', icon: Settings, label: 'Settings' },
];

export const Navigation: React.FC = () => {
  const { navMode } = useLayout();
  const location = useLocation();
  const isNowPlayingPage = location.pathname === '/now-playing';

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  if (navMode === 'sidebar') {
    const sidebarNode = (
      <aside
        aria-label="Primary navigation"
        className={`${isNowPlayingPage ? 'hidden md:flex' : 'flex'} fixed top-0 left-0 bottom-0 z-40 w-16 md:w-56 glass-chrome border-r border-blue-200/15 flex-col justify-between py-4 px-2 md:px-3 safe-pad-top safe-pad-bottom chrome-fixed-bar`}
      >
        <div className="space-y-6">
          <Link
            to="/"
            className="flex items-center justify-center md:justify-start gap-2.5 px-1 md:px-2 py-1 min-h-[44px]"
          >
            <img
              src="/7kmusic.png"
              alt="7K Music"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-blue-200/30 shadow-md shrink-0"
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
                className={({ isActive }) =>
                  `flex items-center justify-center md:justify-start gap-3 px-2 md:px-3 py-2.5 min-h-[44px] rounded-xl text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-blue-400/20 text-white border border-blue-200/25'
                      : 'text-blue-100/70 hover:text-white hover:bg-white/5 border border-transparent'
                  }`
                }
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="hidden md:inline">{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex flex-col items-center md:items-stretch gap-2 pt-3 border-t border-blue-200/10">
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
    <header className="hidden md:block fixed top-0 left-0 right-0 z-40 glass-chrome border-b border-blue-200/12 safe-pad-top chrome-fixed-bar">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="flex items-center gap-2.5 whitespace-nowrap shrink-0"
          >
            <img
              src="/7kmusic.png"
              alt="7K Music"
              className="w-9 h-9 rounded-xl object-cover ring-1 ring-blue-200/30 shadow-md shrink-0"
            />
            <span className="font-semibold text-base text-white tracking-tight whitespace-nowrap shrink-0">
              7K Music
            </span>
          </Link>

          {/* Zone 2: Clean Typography Nav Links */}
          <nav className="flex items-center gap-7" aria-label="Primary navigation">
            {NAV_ITEMS.map(({ to, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'text-white after:absolute after:left-0 after:right-0 after:bottom-0 after:h-[2px] after:bg-blue-300 after:rounded-full'
                      : 'text-blue-100/70 hover:text-white'
                  }`
                }
              >
                {label}
              </NavLink>
            ))}
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center justify-end gap-3 shrink-0 min-w-[116px]">
            <PWAInstallButton />
            <Link
              to="/search"
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200/20 bg-white/5 hover:bg-white/10 px-3.5 py-2 text-xs font-medium text-blue-50 transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span>Find Music</span>
            </Link>
          </div>
        </div>
      </header>
  );

  const mobileBottomNav = isNowPlayingPage ? null : (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed bottom-0 left-0 right-0 z-40 glass-chrome border-t border-blue-200/15 safe-pad-bottom chrome-fixed-bar"
    >
      <div className="grid grid-cols-5 h-16 items-center px-1">
        {NAV_ITEMS.map(({ to, icon: Icon, label }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              `flex flex-col items-center justify-center min-h-[44px] py-1 rounded-xl transition-colors whitespace-nowrap ${
                isActive ? 'text-blue-200' : 'text-blue-100/60 hover:text-white'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : ''}`} />
                <span className="text-[10px] font-medium tracking-tight mt-1 leading-none">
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
