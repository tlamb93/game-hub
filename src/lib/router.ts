import { useCallback, useEffect, useState } from 'react';

/**
 * Tiny hash router. Hash URLs (#/game/hades/deck) work on GitHub Pages with zero server config
 * and never 404 on refresh or deep link.
 */
export type Route =
  | { name: 'catalog' }
  | { name: 'game'; id: string; tab: string | null }
  | { name: 'explore'; title: string }
  | { name: 'data' };

export function parseHash(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'game' && parts[1]) return { name: 'game', id: parts[1], tab: parts[2] ?? null };
  if (parts[0] === 'explore' && parts[1]) return { name: 'explore', title: parts.slice(1).join('/') };
  if (parts[0] === 'data') return { name: 'data' };
  return { name: 'catalog' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'catalog':
      return '#/';
    case 'data':
      return '#/data';
    case 'explore':
      return `#/explore/${encodeURIComponent(route.title)}`;
    case 'game':
      return `#/game/${encodeURIComponent(route.id)}${route.tab ? `/${encodeURIComponent(route.tab)}` : ''}`;
  }
}

export function useHashRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const navigate = useCallback((r: Route, opts: { replace?: boolean } = {}) => {
    const h = href(r);
    if (opts.replace) {
      history.replaceState(null, '', h);
      setRoute(parseHash(h));
    } else {
      window.location.hash = h;
    }
  }, []);
  return { route, navigate };
}
