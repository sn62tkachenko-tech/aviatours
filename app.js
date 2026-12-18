const clubApp = (() => {
  const params = new URLSearchParams(location.search);
  const shared = params.has('cfg');
  const get = id => document.getElementById(id);
  const sessionKey = 'aviatours.access.' + (params.get('cfg') || 'local');
  let admin = params.get('admin') === '1';
  try { admin ||= sessionStorage.getItem(sessionKey) === 'yes'; } catch {}
  const base = new URL(location.protocol === 'file:' ? window.widgetPublicUrl : location.href);
  base.search = base.hash = '';
  let revision = 0;

  async function transform(bytes, stream) {
    const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
    const parts = [];
    let length = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 256000) { await reader.cancel(); throw Error('Размер настроек'); }
      parts.push(value);
    }
    return new Uint8Array(await new Blob(parts).arrayBuffer());
  }

  async function encode(settings) {
    const { pin, answers, ...data } = settings;
    if (!Object.keys(data.legal || {}).length) delete data.legal;
    const bytes = new TextEncoder().encode(JSON.stringify(data));
    if (bytes.length > 256000) throw Error();
    const zipped = await transform(bytes, new CompressionStream('deflate'));
    let raw = '';
    for (const byte of zipped) raw += String.fromCharCode(byte);
    return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  async function decode(token) {
    if (!/^[\w-]{1,350000}$/.test(token)) throw Error();
    const bytes = Uint8Array.from(atob(token.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(await transform(bytes, new DecompressionStream('deflate'))));
    const defaults = window.clubConfig;
    const result = { ...defaults };
    for (const key of Object.keys(defaults)) {
      if (!['pin','answers'].includes(key) && Object.hasOwn(data, key)) result[key] = data[key];
    }
    const validString = value => typeof value === 'string';
    result.legal = Object.fromEntries(['organization','inn','registration','address','email']
      .filter(key => validString(data.legal?.[key]) && data.legal[key].trim())
      .map(key => [key, data.legal[key].trim()]));
    const named = item => validString(item.id) && validString(item.name);
    const validPrice = n => Number.isFinite(n) && n >= 0;
    const percent = n => validPrice(n) && n <= 100;
    const discounts = result.occasionDiscounts;
    if (![result.name,result.city,result.phone,result.insurance,result.souvenir].every(validString) ||
        !result.fleet.every(a => named(a) && validString(a.childPolicy) && Number.isInteger(a.seats) && a.seats > 0 &&
          [15,30,60].every(m => validPrice(a.rates[m])) && ['from30','from60','over60'].every(k => percent(a.discounts[k]))) ||
        !result.routes.every(r => named(r) && (r.id === 'custom' || (Number.isInteger(r.minutes) && r.minutes > 0 &&
          result.fleet.every(a => validPrice(r.prices[a.id]))))) ||
        typeof discounts.enabled !== 'boolean' || !percent(discounts.other.percent) ||
        !discounts.offers.every(o => named(o) && percent(o.percent))) throw Error();
    result.contacts = defaults.contacts.map(c => {
      const recipient = result.contacts.find(item => item.id === c.id)?.recipient ?? '';
      if (!validString(recipient)) throw Error();
      return { ...c, recipient };
    });
    if (!result.contacts.some(c => c.id === result.delivery)) result.delivery = 'simulation';
    return result;
  }

  function showMode() {
    document.body.classList.toggle('admin', admin);
    if (admin) document.querySelector('.settings').open = true;
  }

  async function generate(settings) {
    if (!admin) return;
    const ticket = ++revision;
    const buttons = [...document.querySelectorAll('[data-copy]')];
    for (const btn of buttons) {
      btn.disabled = true;
      btn.textContent = btn.dataset.label;
      get(btn.dataset.copy).value = '';
    }
    try {
      if (settings.routes.some(r => r.prices && settings.fleet.some(a => !Number.isFinite(r.prices[a.id])))) throw Error();
      const token = await encode(settings);
      if (ticket !== revision) return;
      const link = base.href + '?cfg=' + token;
      const src = new URL('widget-button.js', base).href;
      get('direct-code').value = link;
      get('button-code').value = '<script src="' + src + '" data-widget-url="' + link + '" async></script>';
      get('frame-code').value = '<iframe src="' + link + '" width="100%" height="780" frameborder="0" style="border:none; border-radius:16px; max-width:960px;" title="Цифровой Авиа-Диспетчер"></iframe>';
      for (const btn of buttons) btn.disabled = false;
      const real = settings.contacts.find(c => c.id === settings.delivery);
      get('connect-status').textContent = !real?.recipient ? 'Выберите канал и укажите контакт клуба для приёма заявок.' : 'Ссылка содержит текущие настройки. После изменений замените ссылку или код на сайте.';
    } catch {
      if (ticket === revision) get('connect-status').textContent = 'Проверьте цены маршрутов и поддержку сжатия в браузере.';
    }
  }

  function bind(settings, refresh) {
    get('login').onclick = () => {
      get('pin-entry').value = '';
      get('pin-error').textContent = '';
      get('login-dialog').showModal();
    };
    get('pin-form').onsubmit = event => {
      event.preventDefault();
      if (get('pin-entry').value !== settings.pin) {
        get('pin-error').textContent = 'Неверный PIN-код';
        return;
      }
      try { sessionStorage.setItem(sessionKey, 'yes'); } catch {}
      admin = true;
      get('login-dialog').close();
      showMode();
      refresh();
      document.querySelector('.settings').scrollIntoView();
    };
    for (const btn of document.querySelectorAll('[data-copy]')) {
      btn.dataset.label = btn.textContent;
      btn.onclick = async () => {
        const input = get(btn.dataset.copy);
        try {
          await navigator.clipboard.writeText(input.value);
          btn.textContent = 'Скопировано ✓';
        } catch {
          input.focus();
          input.select();
          btn.textContent = document.execCommand('copy') ? 'Скопировано ✓' : 'Выделено для копирования';
        }
      };
    }
  }

  async function start() {
    try {
      if (shared) window.clubConfig = await decode(params.get('cfg'));
      showMode();
      for (const file of ['club-settings.js','certificates.js','dispatcher.js']) {
        await new Promise((resolve,reject) => {
          const script = document.createElement('script');
          script.onload = resolve;
          script.onerror = reject;
          script.src = file;
          document.head.append(script);
        });
      }
      document.body.removeAttribute('inert');
    } catch {
      document.body.removeAttribute('inert');
      document.body.textContent = 'Не удалось загрузить виджет. Проверьте ссылку или обратитесь в клуб.';
    }
  }
  return { start, generate, bind, shared, get admin() { return admin; } };
})();
clubApp.start();
