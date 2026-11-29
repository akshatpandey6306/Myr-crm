'use client';

import { createContext, ReactNode, useContext, useEffect, useState } from 'react';
import { fetchEnabledModules } from '../../lib/module-permissions';

const WorkspaceModuleAccessContext = createContext<string[] | null>(null);
const MODULE_ACCESS_CACHE_TTL_MS = 30_000;
const MODULE_ACCESS_CACHE_PREFIX = 'myr.workspace-modules:';

function activeOrganizationId() {
  try {
    const saved = sessionStorage.getItem('myr.organization');
    const organization = saved ? JSON.parse(saved) as { id?: unknown } : null;
    return typeof organization?.id === 'string' && organization.id ? organization.id : null;
  } catch { return null; }
}

function readCachedModules(organizationId: string | null) {
  if (!organizationId) return null;
  try {
    const value = sessionStorage.getItem(`${MODULE_ACCESS_CACHE_PREFIX}${organizationId}`);
    const cached = value ? JSON.parse(value) as { savedAt?: unknown; enabledModules?: unknown } : null;
    if (!cached || typeof cached.savedAt !== 'number' || Date.now() - cached.savedAt > MODULE_ACCESS_CACHE_TTL_MS ||
        !Array.isArray(cached.enabledModules) || cached.enabledModules.some((module) => typeof module !== 'string')) return null;
    return cached.enabledModules as string[];
  } catch { return null; }
}

export function WorkspaceModuleAccessProvider({ children }: { children: ReactNode }) {
  const [enabledModules, setEnabledModules] = useState<string[] | null>(null);

  useEffect(() => {
    let controller = new AbortController();
    const load = () => {
      controller.abort();
      const requestController = new AbortController();
      controller = requestController;
      const organizationId = activeOrganizationId();
      const cachedModules = readCachedModules(organizationId);
      setEnabledModules(cachedModules);
      void fetchEnabledModules(requestController.signal)
        .then((modules) => {
          if (requestController.signal.aborted || activeOrganizationId() !== organizationId) return;
          setEnabledModules(modules);
          if (organizationId) {
            try { sessionStorage.setItem(`${MODULE_ACCESS_CACHE_PREFIX}${organizationId}`, JSON.stringify({ savedAt: Date.now(), enabledModules: modules })); } catch { /* Session storage is optional. */ }
          }
        })
        .catch(() => {
          if (!requestController.signal.aborted && activeOrganizationId() === organizationId) setEnabledModules((current) => current ?? []);
        });
    };
    load();
    window.addEventListener('myr:organization-changed', load);
    window.addEventListener('myr:workspace-refresh', load);
    return () => {
      controller.abort();
      window.removeEventListener('myr:organization-changed', load);
      window.removeEventListener('myr:workspace-refresh', load);
    };
  }, []);

  return <WorkspaceModuleAccessContext.Provider value={enabledModules}>{children}</WorkspaceModuleAccessContext.Provider>;
}

export function useWorkspaceModuleAccess() {
  return useContext(WorkspaceModuleAccessContext);
}
