'use client';

import { createContext, useContext, useEffect, type ReactNode } from 'react';

type AppHeaderActionContextValue = {
  setAction: (action: (() => void) | undefined) => void;
};

const AppHeaderActionContext = createContext<AppHeaderActionContextValue | null>(null);

export function AppHeaderActionProvider({
  children,
  setAction,
}: {
  children: ReactNode;
  setAction: AppHeaderActionContextValue['setAction'];
}) {
  return <AppHeaderActionContext.Provider value={{ setAction }}>{children}</AppHeaderActionContext.Provider>;
}

export function useRegisterAppHeaderAction(action: () => void) {
  const context = useContext(AppHeaderActionContext);

  if (!context) {
    throw new Error('useRegisterAppHeaderAction must be used inside AppHeaderActionProvider');
  }

  useEffect(() => {
    context.setAction(() => action);

    return () => {
      context.setAction(undefined);
    };
  }, [action, context]);
}
