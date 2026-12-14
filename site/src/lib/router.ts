import { useEffect, useState } from 'react';

/** Hash routes (#/examples/slow-riser) work on any static host. */
export function useRoute(): string[] {
  const parse = () => window.location.hash.replace(/^#\/?/, '')
    .split('/').filter(Boolean);
  const [parts, setParts] = useState(parse);
  useEffect(() => {
    const on = () => { setParts(parse()); };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export const go = (path: string) => { window.location.hash = `#/${path}`; };
