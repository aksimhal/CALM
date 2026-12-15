/**
 * Visit counting with GoatCounter (dashboard: https://calm.goatcounter.com).
 *
 * GoatCounter sets no cookies and stores no personal data. This site sends it
 * only page addresses and the names of a few actions, never anything typed
 * into the calculator. GoatCounter's script does not count visits on
 * localhost, so local development and previews are never counted.
 *
 * The script tag in index.html loads it asynchronously with automatic
 * counting off (no_onload); every page view is sent from here instead, so the
 * #/ part of the address is kept and each section counts as its own page.
 */
type Vars = { path: string; title?: string; event?: boolean };
type GoatCounter = { count?: (v: Vars) => void };

declare global {
  interface Window { goatcounter?: GoatCounter }
}

const queue: Vars[] = [];
let timer: number | undefined;

function flush(): boolean {
  const count = window.goatcounter?.count;
  if (!count) return false;
  while (queue.length) count(queue.shift()!);
  return true;
}

function send(v: Vars) {
  queue.push(v);
  if (flush() || timer !== undefined) return;
  // the script may still be loading (or be blocked): retry for ~20 s
  let tries = 0;
  timer = window.setInterval(() => {
    if (flush() || ++tries > 40) {
      window.clearInterval(timer);
      timer = undefined;
    }
  }, 500);
}

/** One page view per section, e.g. /CALM/#/examples/slow-riser. */
export function trackPage() {
  send({ path: window.location.pathname + window.location.hash, title: document.title });
}

/** A named action. Never pass anything the visitor entered. */
export function trackEvent(name: string) {
  send({ path: name, title: name, event: true });
}
