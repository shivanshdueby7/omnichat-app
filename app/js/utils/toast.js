let container = null;
let activeToasts = new Set();

function ensureContainer() {
  if (container && document.body.contains(container)) return container;
  container = document.createElement('div');
  container.id = 'toastContainer';
  container.setAttribute('aria-live', 'polite');
  container.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:10000;display:flex;flex-direction:column;gap:8px;pointer-events:none;max-width:90vw;';
  document.body.appendChild(container);
  return container;
}

const ICONS = {
  success: '✓',
  error: '✕',
  warn: '!',
  info: 'i'
};

const COLORS = {
  success: { bg: 'rgba(46, 125, 50, 0.95)', fg: '#ffffff' },
  error:   { bg: 'rgba(211, 47, 47, 0.95)', fg: '#ffffff' },
  warn:    { bg: 'rgba(245, 124, 0, 0.95)', fg: '#ffffff' },
  info:    { bg: 'rgba(62, 39, 35, 0.95)',  fg: '#ffffff' }
};

export function toast(message, opts = {}) {
  const { type = 'info', duration = 3000 } = opts;
  const c = ensureContainer();
  const t = document.createElement('div');
  t.setAttribute('role', type === 'error' ? 'alert' : 'status');
  const color = COLORS[type] || COLORS.info;
  t.style.cssText = [
    'pointer-events:auto',
    'background:' + color.bg,
    'color:' + color.fg,
    'padding:12px 16px',
    'border-radius:10px',
    'box-shadow:0 10px 30px rgba(0,0,0,0.4)',
    'font-family:Inter,system-ui,sans-serif',
    'font-size:0.9rem',
    'font-weight:500',
    'max-width:90vw',
    'display:flex',
    'align-items:center',
    'gap:10px',
    'opacity:0',
    'transform:translateY(20px)',
    'transition:opacity 200ms ease, transform 200ms ease',
    'word-break:break-word'
  ].join(';');
  t.innerHTML = '';
  const icon = document.createElement('span');
  icon.textContent = ICONS[type] || ICONS.info;
  icon.style.cssText = 'display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,0.2);font-size:0.75rem;flex-shrink:0;';
  const text = document.createElement('span');
  text.textContent = String(message);
  t.appendChild(icon);
  t.appendChild(text);
  c.appendChild(t);
  activeToasts.add(t);
  requestAnimationFrame(() => {
    t.style.opacity = '1';
    t.style.transform = 'translateY(0)';
  });
  const id = setTimeout(() => dismiss(t), duration);
  t._dismiss = () => { clearTimeout(id); dismiss(t); };
  t.addEventListener('click', () => dismiss(t));
  return t._dismiss;
}

function dismiss(t) {
  if (!activeToasts.has(t)) return;
  activeToasts.delete(t);
  t.style.opacity = '0';
  t.style.transform = 'translateY(20px)';
  setTimeout(() => t.remove(), 250);
}

export function dismissAll() {
  for (const t of activeToasts) dismiss(t);
}

export const success = (m, o) => toast(m, { ...o, type: 'success' });
export const error   = (m, o) => toast(m, { ...o, type: 'error' });
export const warn    = (m, o) => toast(m, { ...o, type: 'warn' });
export const info    = (m, o) => toast(m, { ...o, type: 'info' });
