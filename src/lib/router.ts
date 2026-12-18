import { useCallback, useEffect, useState } from 'react';

/**
 * Tiny hash router. Hash URLs (#/game/hades/deck) work on GitHub Pages with zero server config
 * and never 404 on refresh or deep link.
 */
export type Route =
  | { name: 'catalog' }
  | { name: 'game'; id: string; tab: string | null }
  | { name: 'explore'; title: string }
  | { name: 'data' }
  | { name: 'library'; tab?: 'picks' | 'ratings' }
  | { name: 'rate' };

/**
 * Hashes are plain names (letters, digits, hyphens) so they survive claude.ai artifact links:
 *   #catalog · #data · #rate · #library · #library-ratings · #game-<id> · #game-<id>--<tab> · #find-<slug>
 * The older "#/game/<id>/<tab>" form is still understood.
 */
const titles = new Map<string, string>();

function slug(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function titleFromSlug(s: string): string {
  return titles.get(s) ?? s.split('-').filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
}

export function parseHash(hash: string): Route {
  const h = hash.replace(/^#/, '');
  if (h.startsWith('/')) {
    const parts = h.split('/').filter(Boolean).map(decodeURIComponent);
    if (parts[0] === 'game' && parts[1]) return { name: 'game', id: parts[1], tab: parts[2] ?? null };
    if (parts[0] === 'explore' && parts[1]) return { name: 'explore', title: parts.slice(1).join('/') };
    if (parts[0] === 'data') return { name: 'data' };
    return { name: 'catalog' };
  }
  if (h === 'data') return { name: 'data' };
  if (h === 'rate') return { name: 'rate' };
  if (h === 'library' || h === 'library-picks') return { name: 'library', tab: 'picks' };
  if (h === 'library-ratings') return { name: 'library', tab: 'ratings' };
  let m = /^game-(.+?)(?:--([a-z]+))?$/.exec(h);
  if (m) return { name: 'game', id: m[1], tab: m[2] ?? null };
  m = /^find-(.+)$/.exec(h);
  if (m) return { name: 'explore', title: titleFromSlug(m[1]) };
  return { name: 'catalog' };
}

export function href(route: Route): string {
  switch (route.name) {
    case 'catalog':
      return '#catalog';
    case 'data':
      return '#data';
    case 'rate':
      return '#rate';
    case 'library':
      return route.tab === 'ratings' ? '#library-ratings' : '#library';
    case 'explore': {
      const s = slug(route.title) || 'game';
      titles.set(s, route.title);
      return `#find-${s}`;
    }
    case 'game':
      return `#game-${slug(route.id) || route.id}${route.tab ? `--${route.tab}` : ''}`;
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
