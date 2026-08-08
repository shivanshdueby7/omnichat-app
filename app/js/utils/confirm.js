let activeModal = null;

function close() {
  if (!activeModal) return;
  const { overlay, onCancel } = activeModal;
  activeModal = null;
  overlay.style.opacity = '0';
  setTimeout(() => overlay.remove(), 200);
  document.removeEventListener('keydown', onKey);
  if (onCancel) onCancel();
}

function onKey(e) {
  if (!activeModal) return;
  if (e.key === 'Escape') close();
  if (e.key === 'Enter' && activeModal) activeModal.confirmBtn.click();
}

export function confirmDialog({ title = 'Are you sure?', message = '', confirmText = 'Confirm', cancelText = 'Cancel', danger = false } = {}) {
  return new Promise((resolve) => {
    if (activeModal) close();

    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.style.cssText = [
      'position:fixed', 'top:0', 'left:0', 'right:0', 'bottom:0',
      'background:rgba(0,0,0,0.6)', 'backdrop-filter:blur(6px)',
      'display:flex', 'align-items:center', 'justify-content:center',
      'z-index:9999', 'opacity:0', 'transition:opacity 200ms ease',
      'padding:1rem'
    ].join(';');

    const card = document.createElement('div');
    card.style.cssText = [
      'background:var(--color-bg-panel,#3e2723)', 'color:#fff',
      'border-radius:16px', 'padding:1.5rem', 'max-width:420px', 'width:100%',
      'box-shadow:0 20px 60px rgba(0,0,0,0.5)', 'border:1px solid rgba(255,255,255,0.1)',
      'transform:scale(0.95)', 'transition:transform 200ms ease',
      'font-family:Inter,system-ui,sans-serif'
    ].join(';');

    const h = document.createElement('h3');
    h.textContent = title;
    h.style.cssText = 'margin:0 0 0.5rem 0;font-size:1.15rem;font-weight:600;';

    const p = document.createElement('p');
    p.textContent = message;
    p.style.cssText = 'margin:0 0 1.25rem 0;color:rgba(255,255,255,0.7);font-size:0.9rem;line-height:1.5;';

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:0.5rem;justify-content:flex-end;';

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = cancelText;
    cancelBtn.style.cssText = 'padding:0.55rem 1.1rem;background:transparent;color:rgba(255,255,255,0.7);border:1px solid rgba(255,255,255,0.2);border-radius:8px;cursor:pointer;font-weight:500;font-size:0.9rem;font-family:inherit;';

    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = confirmText;
    confirmBtn.style.cssText = [
      'padding:0.55rem 1.1rem', 'color:#fff', 'border:none', 'border-radius:8px',
      'cursor:pointer', 'font-weight:600', 'font-size:0.9rem', 'font-family:inherit',
      'background:' + (danger ? 'var(--color-danger,#d32f2f)' : 'var(--color-primary,#5d4037)')
    ].join(';');

    actions.appendChild(cancelBtn);
    actions.appendChild(confirmBtn);
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    activeModal = { overlay, confirmBtn, onCancel: () => resolve(false) };

    cancelBtn.onclick = () => { activeModal = null; close(); };
    confirmBtn.onclick = () => {
      const m = activeModal;
      activeModal = null;
      m.overlay.style.opacity = '0';
      setTimeout(() => m.overlay.remove(), 200);
      document.removeEventListener('keydown', onKey);
      resolve(true);
    };
    overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
    document.addEventListener('keydown', onKey);

    requestAnimationFrame(() => {
      overlay.style.opacity = '1';
      card.style.transform = 'scale(1)';
    });
    setTimeout(() => confirmBtn.focus(), 50);
  });
}

export function promptDialog({ title = 'Enter value', message = '', placeholder = '', initialValue = '', confirmText = 'OK', cancelText = 'Cancel' } = {}) {
  return new Promise((resolve) => {
    if (activeModal) close();

    const overlay = document.createElement('div');
    overlay.setAttribute('role', 'dialog');
    overlay.style.cssText = 'position:fixed;top:0;left:0;right:0;bottom:0;background:rgba(0,0,0,0.6);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;z-index:9999;opacity:0;transition:opacity 200ms ease;padding:1rem;';

    const card = document.createElement('div');
    card.style.cssText = 'background:var(--color-bg-panel,#3e2723);color:#fff;border-radius:16px;padding:1.5rem;max-width:420px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,0.5);border:1px solid rgba(255,255,255,0.1);transform:scale(0.95);transition:transform 200ms ease;font-family:Inter,system-ui,sans-serif;';

    const h = document.createElement('h3');
    h.textContent = title;
    h.style.cssText = 'margin:0 0 0.5rem 0;font-size:1.15rem;font-weight:600;';
    const p = document.createElement('p');
    p.textContent = message;
    p.style.cssText = 'margin:0 0 1rem 0;color:rgba(255,255,255,0.7);font-size:0.9rem;line-height:1.5;';
    const input = document.createElement('input');
    input.type = 'text';
    input.value = initialValue;
    input.placeholder = placeholder;
    input.style.cssText = 'width:100%;box-sizing:border-box;padding:0.7rem 0.9rem;background:rgba(255,255,255,0.05);border:1px solid rgba(255,255,255,0.15);color:#fff;border-radius:8px;font-size:0.95rem;font-family:inherit;outline:none;margin-bottom:1rem;';

    const actions = document.createElement('div');
    actions.style.cssText = 'display:flex;gap:0.5rem;justify-content:flex-end;';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.textContent = cancelText;
    cancelBtn.style.cssText = 'padding:0.55rem 1.1rem;background:transparent;color:rgba(255,255,255,0.7);border:1px solid rgba(255,255,255,0.2);border-radius:8px;cursor:pointer;font-weight:500;font-size:0.9rem;font-family:inherit;';
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.textContent = confirmText;
    confirmBtn.style.cssText = 'padding:0.55rem 1.1rem;background:var(--color-primary,#5d4037);color:#fff;border:none;border-radius:8px;cursor:pointer;font-weight:600;font-size:0.9rem;font-family:inherit;';

    actions.appendChild(cancelBtn);
    actions.appendChild(confirmBtn);
    card.appendChild(h);
    card.appendChild(p);
    card.appendChild(input);
    card.appendChild(actions);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    activeModal = { overlay, confirmBtn, onCancel: () => resolve(null) };
    const finish = (val) => {
      const m = activeModal;
      activeModal = null;
      if (m) {
        m.overlay.style.opacity = '0';
        setTimeout(() => m.overlay.remove(), 200);
        document.removeEventListener('keydown', onKey);
      }
      resolve(val);
    };
    cancelBtn.onclick = () => finish(null);
    confirmBtn.onclick = () => finish(input.value);
    overlay.addEventListener('click', (e) => { if (e.target === overlay) finish(null); });
    document.addEventListener('keydown', onKey);
    function onKey(e) {
      if (e.key === 'Escape') finish(null);
      if (e.key === 'Enter') finish(input.value);
    }
    requestAnimationFrame(() => {
      overlay.style.opacity = '1';
      card.style.transform = 'scale(1)';
      input.focus();
      input.select();
    });
  });
}
