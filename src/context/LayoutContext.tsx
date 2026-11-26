import React, { createContext, useContext, useEffect, useState } from 'react';

export type NavMode = 'bar' | 'sidebar';

const NAV_MODE_STORAGE_KEY = '7k-nav-mode-v1';

interface LayoutContextValue {
  navMode: NavMode;
  setNavMode: (mode: NavMode) => void;
}

const LayoutContext = createContext<LayoutContextValue | undefined>(undefined);

function getInitialNavMode(): NavMode {
  try {
    const saved = localStorage.getItem(NAV_MODE_STORAGE_KEY);
    if (saved === 'bar' || saved === 'sidebar') {
      return saved;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'bar';
}

export const LayoutProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [navMode, setNavModeState] = useState<NavMode>(getInitialNavMode);

  const setNavMode = (mode: NavMode) => {
    setNavModeState(mode);
    try {
      localStorage.setItem(NAV_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  };

  useEffect(() => {
    document.documentElement.dataset.navMode = navMode;
  }, [navMode]);

  return (
    <LayoutContext.Provider value={{ navMode, setNavMode }}>
      {children}
    </LayoutContext.Provider>
  );
};

// eslint-disable-next-line react-refresh/only-export-components
export function useLayout() {
  const context = useContext(LayoutContext);
  if (!context) {
    throw new Error('useLayout must be used within LayoutProvider');
  }
  return context;
}
