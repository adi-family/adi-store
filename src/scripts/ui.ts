// Everything a page does once it is loaded. Each part adds to markup that already works
// without it: the gallery is a scrollable strip of anchors, the search box a form, a command
// selectable text. Nothing here fetches anything.

// ---- install handoff: try the ADI app (adi://), fall back to the browser panel ----------------
// A link's `href` is the browser panel URL so it works with no script or ⌘-click. When clicked
// normally, try `adi://` first; if the OS does not recognize the scheme (older ADI.app, Linux,
// browser-only install) the tab stays focused and we fall back to the browser panel automatically.
for (const link of document.querySelectorAll<HTMLAnchorElement>('a[data-install-app]')) {
  link.addEventListener('click', (event) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
    const appHref = link.dataset.installApp;
    const webHref = link.href;
    if (!appHref || !webHref) return;
    event.preventDefault();

    let handedOff = false;
    const cancel = () => {
      handedOff = true;
      cleanup();
    };
    const onVisibility = () => {
      if (document.hidden) cancel();
    };
    const cleanup = () => {
      clearTimeout(timer);
      window.removeEventListener('blur', cancel);
      window.removeEventListener('pagehide', cancel);
      document.removeEventListener('visibilitychange', onVisibility);
    };

    window.addEventListener('blur', cancel, { once: true });
    window.addEventListener('pagehide', cancel, { once: true });
    document.addEventListener('visibilitychange', onVisibility);

    const timer = setTimeout(() => {
      cleanup();
      if (!handedOff && !document.hidden) {
        // Don't pass `noopener` in the features string: per the HTML spec that forces
        // `window.open` to return `null` even when the new tab opened, which would falsely
        // trigger the same-tab fallback. Clear `opener` after opening instead.
        const opened = window.open(webHref, '_blank');
        if (opened) {
          opened.opener = null;
        } else {
          window.location.href = webHref;
        }
      }
    }, 700);

    window.location.href = appHref;
  });
}

// ---- copy a command ---------------------------------------------------------------------------
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy ?? '');
    } catch {
      return; // no clipboard here (an insecure origin, a denied permission): the text is still selectable
    }
    button.classList.add('is-done');
    setTimeout(() => button.classList.remove('is-done'), 1600);
  });
}

// ---- share the page ---------------------------------------------------------------------------
// The system's share sheet where there is one, the address on the clipboard where there is not.
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-share]')) {
  const label = button.querySelector<HTMLElement>('[data-share-label]');
  const idle = label?.textContent ?? '';
  button.addEventListener('click', async () => {
    const page = { title: document.title, url: location.href };
    try {
      if (navigator.share) {
        await navigator.share(page);
        return;
      }
      await navigator.clipboard.writeText(page.url);
      if (label) label.textContent = 'Link copied';
      setTimeout(() => {
        if (label) label.textContent = idle;
      }, 1600);
    } catch {
      // dismissed, or refused: nothing to say
    }
  });
}

// ---- a menu closes when the reader looks elsewhere ---------------------------------------------
for (const menu of document.querySelectorAll<HTMLDetailsElement>('details[data-menu]')) {
  document.addEventListener('click', (event) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
  menu.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary')?.focus();
  });
}

// ---- the gallery ------------------------------------------------------------------------------
for (const gallery of document.querySelectorAll<HTMLElement>('[data-gallery]')) {
  const stage = gallery.querySelector<HTMLElement>('[data-stage]');
  if (!stage) continue;
  const shots = [...stage.children] as HTMLElement[];
  const thumbs = [...gallery.querySelectorAll<HTMLElement>('[data-thumb]')];
  const caption = gallery.querySelector<HTMLElement>('[data-caption-out]');
  const counter = gallery.querySelector<HTMLElement>('[data-counter]');
  if (shots.length === 0) continue;
  let at = -1;

  const show = (i: number) => {
    if (i === at) return;
    at = i;
    if (caption) caption.textContent = shots[i]?.dataset.caption ?? '';
    if (counter) counter.textContent = `${i + 1} of ${shots.length}`;
    thumbs.forEach((thumb, n) => thumb.classList.toggle('is-on', n === i));
  };

  // The browser owns the scrolling; this only reads where it got to. Position rather than an
  // IntersectionObserver: `isIntersecting` is true for any sliver of an item, so mid-scroll two
  // of them report at once and the counter can settle on the one being left.
  const base = shots[0]?.offsetLeft ?? 0;
  const nearest = () => {
    let best = 0;
    let closest = Infinity;
    shots.forEach((shot, i) => {
      const distance = Math.abs(shot.offsetLeft - base - stage.scrollLeft);
      if (distance < closest) {
        closest = distance;
        best = i;
      }
    });
    return best;
  };

  // While an arrow or a thumbnail is steering, the position is a prediction rather than an
  // answer: mid-flight `nearest()` is still the item being left, and letting it repaint would
  // undo the step — two quick presses of Next would both land on the same picture.
  let steeringUntil = 0;
  stage.addEventListener(
    'scroll',
    () => {
      if (Date.now() >= steeringUntil) show(nearest());
    },
    { passive: true },
  );

  const go = (i: number) => {
    steeringUntil = Date.now() + 700;
    show(i);
    // The stage's own scroll position, not `scrollIntoView`: that would also scroll the page to
    // bring the stage into view, and pressing a thumbnail must not move the page.
    stage.scrollTo({ left: (shots[i]?.offsetLeft ?? 0) - base, behavior: 'smooth' });
  };

  // Wrapping: at the last one, Next is the first one again.
  for (const button of gallery.querySelectorAll<HTMLElement>('[data-step]')) {
    button.addEventListener('click', () => go((at + Number(button.dataset.step) + shots.length) % shots.length));
  }

  // A thumbnail is an anchor, so it already scrolls the stage. Taking the click stops the page
  // jumping to the strip as well, and keeps the address bar out of it.
  thumbs.forEach((thumb, i) => {
    thumb.addEventListener('click', (event) => {
      event.preventDefault();
      go(i);
    });
  });

  show(0);
}

// ---- search -----------------------------------------------------------------------------------
// Only the front page has a shelf to filter (`data-shelf`); on every other page the box is the
// plain form it is, and submitting it goes there. The filter is a substring test against text
// each card already carries, so there is no index to fetch and nothing to keep in step.
const shelf = document.querySelector<HTMLElement>('[data-shelf]');
const input = document.querySelector<HTMLInputElement>('[data-search-input]');
if (shelf && input) {
  const cards = [...shelf.querySelectorAll<HTMLElement>('[data-card]')];
  const none = document.querySelector<HTMLElement>('[data-search-none]');
  const count = document.querySelector<HTMLElement>('[data-search-count]');
  const idle = count?.textContent ?? '';

  const apply = (raw: string) => {
    const words = raw.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const card of cards) {
      const hit = words.every((word) => (card.dataset.search ?? '').includes(word));
      const row = card.closest('li') ?? card;
      row.toggleAttribute('hidden', !hit);
      if (hit) shown += 1;
    }
    // While a query is typed, the page is its results: the featured item and the other shelves
    // step aside (styles/global.css, `[data-searching]`).
    document.body.toggleAttribute('data-searching', words.length > 0);
    none?.toggleAttribute('hidden', shown > 0);
    if (count) count.textContent = words.length > 0 ? `${shown} of ${cards.length}` : idle;
  };

  const fromAddress = new URLSearchParams(location.search).get('q') ?? '';
  if (fromAddress) {
    input.value = fromAddress;
    apply(fromAddress);
  }

  input.addEventListener('input', () => {
    apply(input.value);
    // The address follows the box, so a filtered shelf can be linked to and survives a reload.
    const url = new URL(location.href);
    if (input.value.trim()) url.searchParams.set('q', input.value.trim());
    else url.searchParams.delete('q');
    history.replaceState(null, '', url);
  });
  // The form would reload the page to show what is already on screen.
  input.form?.addEventListener('submit', (event) => event.preventDefault());
}

// `/` puts the cursor in the search box, as it does in most places a developer searches.
document.addEventListener('keydown', (event) => {
  if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey || !input) return;
  const target = event.target as HTMLElement | null;
  if (target?.closest('input, textarea, select, [contenteditable]')) return;
  event.preventDefault();
  input.focus();
});
