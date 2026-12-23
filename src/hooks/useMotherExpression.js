import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Mother hen expression: idle by default; success/angry are temporary flashes.
 * A newer flash always replaces the older one (single timer), so expressions never conflict
 * and never stay stuck.
 */
export function useMotherExpression() {
  const [state, setState] = useState({ expr: 'idle', key: 0 });
  const timer = useRef(null);
  const flash = useCallback((expr, ms = 1000) => {
    clearTimeout(timer.current);
    setState((s) => ({ expr, key: s.key + 1 }));
    timer.current = setTimeout(() => setState((s) => ({ expr: 'idle', key: s.key })), ms);
  }, []);
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    setState((s) => ({ expr: 'idle', key: s.key }));
  }, []);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [state, flash, reset];
}
