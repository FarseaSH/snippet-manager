import { createContext, useCallback, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type ReactNode, type RefObject, type SetStateAction } from 'react';

interface WorkspaceState {
  owners: ReadonlySet<string>;
  setOwners: Dispatch<SetStateAction<ReadonlySet<string>>>;
  workspace: RefObject<HTMLElement | null>;
}
const Context = createContext<WorkspaceState | null>(null);

export function WorkspaceFullscreenProvider({ children }: { children: ReactNode }) {
  const [owners, setOwners] = useState<ReadonlySet<string>>(() => new Set());
  const workspace = useRef<HTMLElement>(null);
  const value = useMemo(() => ({ owners, setOwners, workspace }), [owners]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useWorkspaceFullscreen() {
  const value = useContext(Context);
  if (!value) throw new Error('WorkspaceFullscreenProvider is required');
  return { ...value, expanded: value.owners.size > 0 };
}

export function useFullscreenRange(active: boolean) {
  const id = useId();
  const { owners, setOwners } = useWorkspaceFullscreen();
  const expanded = owners.has(id);
  const setExpanded = useCallback((next: boolean) => {
    setOwners(previous => {
      if (previous.has(id) === next) return previous;
      const updated = new Set(previous);
      if (next) updated.add(id); else updated.delete(id);
      return updated;
    });
  }, [id, setOwners]);
  useLayoutEffect(() => { if (!active) setExpanded(false); }, [active, setExpanded]);
  useLayoutEffect(() => () => setExpanded(false), [setExpanded]);
  return { expanded, setExpanded };
}

export function useFullscreenBounds(enabled: boolean, detailAnchor?: RefObject<HTMLElement | null>) {
  const { workspace } = useWorkspaceFullscreen();
  const [bounds, setBounds] = useState<{ left: number; top: number; width: number; height: number }>();
  useLayoutEffect(() => {
    const element = detailAnchor?.current?.closest<HTMLElement>('.detail-region') ?? workspace.current;
    if (!enabled || !element) return;
    const measure = () => {
      const { left, top, width, height } = element.getBoundingClientRect();
      setBounds(previous => previous?.left === left && previous.top === top && previous.width === width && previous.height === height ? previous : { left, top, width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [enabled, workspace, detailAnchor]);
  return enabled ? bounds : undefined;
}
