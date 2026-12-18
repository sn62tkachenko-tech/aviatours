(() => {
  const script = document.currentScript;
  if (!script?.dataset.widgetUrl || document.getElementById('aviatours-launcher')) return;
  const url = new URL(script.dataset.widgetUrl, script.src);
  if (!['https:', 'http:', 'file:'].includes(url.protocol)) return;
  function mount() {
    const host = document.createElement('div');
    host.id = 'aviatours-launcher';
    const root = host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      :host{all:initial;font:15px/1.45 system-ui;color:#f1f5f9}
      .dock{position:fixed;right:16px;bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483646;text-align:right}
      button{cursor:pointer;border:none;font:inherit;color:inherit;background:#203653;border-radius:24px;padding:8px 13px}
      .launch{background:#ffbb44;color:#172135;font-weight:700;padding:13px 20px;box-shadow:0 6px 24px #08122444}
      aside{box-sizing:border-box;width:min(300px,calc(100vw - 32px));margin-bottom:12px;padding:16px;border-radius:18px;background:#142139;text-align:left;box-shadow:0 8px 28px #08122444}
      aside button{float:right;margin:-6px -6px 4px 8px}
      @media(prefers-reduced-motion:no-preference){aside{animation:appear .35s ease-out}@keyframes appear{from{opacity:0;transform:translateY(8px)}}}
      dialog{padding:0;border:0;border-radius:18px;width:min(760px,96vw);height:min(860px,94dvh);background:#101b30;color:white;overflow:hidden}
      dialog::backdrop{background:#060d20aa}
      header{height:48px;display:flex;align-items:center;justify-content:flex-end;padding:0 8px}
      iframe{display:block;width:100%;height:calc(100% - 48px);border:0}
    </style>
    <div class="dock"><aside hidden><button aria-label="Скрыть подсказку">✕</button>Летите с детьми или выбираете подарок? Рассчитайте полёт за 15 секунд без звонка</aside>
    <button class="launch">✈ Рассчитать полёт</button></div>
    <dialog aria-label="Расчёт полёта"><header><button aria-label="Закрыть виджет">✕</button></header><iframe title="Цифровой Авиа-Диспетчер" allow="clipboard-write"></iframe></dialog>`;
    document.body.append(host);
    const dialog = root.querySelector('dialog');
    const hint = root.querySelector('aside');
    const frame = root.querySelector('iframe');
    let opened = false;
    const schedule = () => setTimeout(() => { if (!opened) hint.hidden = false; }, 10000);
    if (document.readyState === 'complete') schedule();
    else window.addEventListener('load', schedule, { once: true });
    hint.querySelector('button').onclick = () => { hint.hidden = true; };
    root.querySelector('.launch').onclick = () => {
      opened = true;
      hint.hidden = true;
      if (!frame.hasAttribute('src')) frame.src = url.href;
      dialog.showModal();
    };
    dialog.querySelector('button').onclick = () => dialog.close();
  }
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });
})();
