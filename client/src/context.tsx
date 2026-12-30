import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setCsrf } from './lib/api';
import { initMetrika } from './lib/analytics';
import type { Content, User } from './types';

interface AppState {
  content: Content | null;
  user: User | null;
  ready: boolean;
  refreshSession: () => Promise<void>;
}
const AppCtx = createContext<AppState>(null as unknown as AppState);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children }: { children: ReactNode }) {
  const [content, setContent] = useState<Content | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  const refreshSession = useCallback(async () => {
    const s = await api<{ csrf: string; user: User | null }>('/api/session');
    setCsrf(s.csrf);
    setUser(s.user);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await refreshSession();
        const c = await api<Content>('/api/content');
        setContent(c);
        initMetrika(c.integrations.metrikaId);
      } catch { /* показываем сообщение ниже */ }
      setReady(true);
    })();
  }, [refreshSession]);

  const value = useMemo(() => ({ content, user, ready, refreshSession }), [content, user, ready, refreshSession]);
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}

export interface ChosenTariff { id: string; service: string; title: string }
interface UiState {
  chosen: ChosenTariff | null;
  setChosen: (c: ChosenTariff | null) => void;
  modalOpen: boolean;
  preset: { service: string; n: number };
  openModal: (serviceId?: string) => void;
  closeModal: () => void;
}
const UiCtx = createContext<UiState>(null as unknown as UiState);
export const useUi = () => useContext(UiCtx);

export function UiProvider({ children }: { children: ReactNode }) {
  const [chosen, setChosen] = useState<ChosenTariff | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [preset, setPreset] = useState({ service: '', n: 0 });
  const openModal = useCallback((serviceId?: string) => {
    setPreset((p) => ({ service: serviceId ?? '', n: p.n + 1 }));
    setModalOpen(true);
  }, []);
  const closeModal = useCallback(() => setModalOpen(false), []);
  const value = useMemo(() => ({ chosen, setChosen, modalOpen, preset, openModal, closeModal }), [chosen, modalOpen, preset, openModal, closeModal]);
  return <UiCtx.Provider value={value}>{children}</UiCtx.Provider>;
}
