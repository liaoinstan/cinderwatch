// Replaced by the game/benchmark packer. Keys are soldier content IDs.
const HERO_PORTRAITS = /*__HERO_PORTRAITS__*/{};

// The browser plays only the bound image. No clock, canvas animation or renderer dependency.
// The menu needs a DOM fallback; the battle HUD can draw the existing pixel icon itself.
function createHeroPortrait(image, useStaticIcon = false) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const icons = new Map(), failed = new Set();
  let selected = null, source = null, animated = false;

  function icon(id) {
    if (!icons.has(id)) {
      const [w, h] = PX.iconSize(id);
      if (!w || !h) return null;
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      PX.icon(canvas.getContext('2d'), id, 0, 0, 1);
      icons.set(id, canvas.toDataURL());
    }
    return icons.get(id);
  }
  function refresh() {
    const id = document.hidden ? null : selected;
    animated = !!(id && !motion.matches && !failed.has(id) && HERO_PORTRAITS[id]);
    const next = animated ? HERO_PORTRAITS[id] : (id && useStaticIcon ? icon(id) : null);
    if (next === source) return;
    source = next;
    image.hidden = !next;
    if (next) image.src = next;
    else image.removeAttribute('src');
  }
  function select(id) {
    if (selected !== id) { selected = id; refresh(); }
    return !!source && image.complete && image.naturalWidth > 0;
  }
  function onError() {
    if (animated) { failed.add(selected); refresh(); }
  }
  motion.addEventListener('change', refresh);
  document.addEventListener('visibilitychange', refresh);
  image.addEventListener('error', onError);
  return { image, select, dispose() {
    select(null);
    image.removeEventListener('error', onError);
    motion.removeEventListener('change', refresh);
    document.removeEventListener('visibilitychange', refresh);
  } };
}
