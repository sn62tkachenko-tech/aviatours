const storageKey = 'aviatours.club.v1';
try {
  const local = localStorage.getItem(storageKey);
  // A shared URL supplies public settings only. Keep the PIN local to this browser.
  if (clubApp.shared && local) window.clubConfig.pin = JSON.parse(local).pin ?? window.clubConfig.pin;
  const saved = clubApp.shared ? null : local;
  if (saved) {
    const defaults = window.clubConfig;
    const previous = JSON.parse(saved);
    const fleet = (previous.fleet ?? defaults.fleet).map((aircraft) => {
      const { discount = 0, ...fields } = aircraft;
      return {
        ...fields,
        discounts: fields.discounts ?? { from30: 0, from60: discount, over60: discount },
        childPolicy: fields.childPolicy ?? defaults.fleet.find((item) => item.id === fields.id)?.childPolicy ?? ''
      };
    });
    if (previous.routes?.some(route => 'price' in route) && !fleet.some(a => a.id === 'mi8' || /ми[ -]?8/i.test(a.name))) {
      fleet.push(defaults.fleet.find(a => a.id === 'mi8'));
    }
    if (previous.name === 'Аэроклуб «Горизонт»' && previous.city === 'Красноярск') {
      previous.name = defaults.name;
      previous.city = defaults.city;
    }
    const occasionDiscounts = { ...defaults.occasionDiscounts, ...previous.occasionDiscounts };
    window.clubConfig = { ...defaults, ...previous, fleet, occasionDiscounts, answers: defaults.answers };
  }
} catch {
  // The bundled defaults still work when browser storage is unavailable.
}

const backupKey = storageKey + '.previous';
const individual = { id: 'custom', name: 'Индивидуальный маршрут' };
function approvedRoutes(routes) {
  return routes.filter(route => route.id !== individual.id && route.name.trim().toLowerCase() !== individual.name.toLowerCase());
}
const loadedClub = window.clubConfig;
loadedClub.routes = approvedRoutes(loadedClub.routes).map(route => ({
  id: route.id, name: route.name, minutes: route.minutes ?? 30,
  prices: Object.fromEntries(loadedClub.fleet.map(a => [a.id, route.prices?.[a.id] ?? (a.rates[30] + (route.price ?? 0))]))
})).concat(individual);

function settingsField(parent, caption, value, options = {}) {
  const label = document.createElement('label');
  label.textContent = caption;
  const { multiline, ...attributes } = options;
  const input = document.createElement(multiline ? 'textarea' : 'input');
  Object.assign(input, { value, ...attributes });
  label.append(input);
  parent.append(label);
  return input;
}

const settingsTemplate = document.getElementById('settings').cloneNode(true);
function initSettings(current, onUpdate) {
  let saved = structuredClone(current);
  const config = structuredClone(current);
  const form = document.getElementById('settings');
  const restore = document.getElementById('restore');
  try { restore.disabled = !localStorage.getItem(backupKey); } catch { restore.disabled = true; }
  function resetPanel(message) {
    form.replaceWith(settingsTemplate.cloneNode(true));
    initSettings(current, onUpdate);
    document.getElementById('settings-status').textContent = message;
  }
  document.getElementById('discard').onclick = () => {
    if (!confirm('Отменить все несохранённые правки?')) return;
    Object.assign(current, saved);
    resetPanel('Правки отменены.');
    onUpdate();
  };
  restore.onclick = () => {
    if (!confirm('Восстановить предыдущие настройки? Несохранённые правки будут потеряны.')) return;
    try {
      const previous = JSON.parse(localStorage.getItem(backupKey));
      if (!previous?.fleet || !previous.routes) throw Error();
      localStorage.setItem(storageKey, JSON.stringify(previous));
      localStorage.removeItem(backupKey);
      Object.assign(current, { legal: {} }, previous);
    } catch { status.textContent = 'Не удалось восстановить настройки.'; return; }
    resetPanel('Предыдущие настройки восстановлены.');
    onUpdate();
  };
  const clubFields = document.getElementById('club-fields');
  const contactFields = document.getElementById('contact-fields');
  const fleetFields = document.getElementById('fleet-settings');
  const status = document.getElementById('settings-status');
  const fields = {
    pin: settingsField(clubFields, 'PIN-код клуба (4–12 цифр)', config.pin, { type: 'password', inputMode: 'numeric', pattern: '[0-9]{4,12}', required: true, autoComplete: 'new-password' }),
    name: settingsField(clubFields, 'Название аэроклуба', config.name, { required: true }),
    city: settingsField(clubFields, 'Город', config.city),
    insurance: settingsField(clubFields, 'Условия и сумма страховки', config.insurance, { multiline: true }),
    souvenir: settingsField(clubFields, 'Посвящение / сувенир после полёта', config.souvenir, { multiline: true })
  };
  fields.delivery = document.getElementById('delivery');
  fields.delivery.add(new Option('Симуляция (демо-показ на экране)', 'simulation'));
  for (const c of config.contacts) fields.delivery.add(new Option(c.name, c.id));
  fields.delivery.value = config.delivery;
  const legalInputs = new Map();
  for (const [key, caption, options] of [
    ['organization', 'Название организации / ИП', {}],
    ['inn', 'ИНН', { inputMode: 'numeric' }],
    ['registration', 'ОГРН / ОГРНИП', { inputMode: 'numeric' }],
    ['address', 'Юридический / фактический адрес', { multiline: true }],
    ['email', 'Email для обращений по персональным данным', { type: 'email' }]
  ]) {
    legalInputs.set(key, settingsField(document.getElementById('legal-fields'), caption, config.legal?.[key] ?? '', options));
  }
  const contactInputs = new Map();
  for (const id of ['max', 'phone', 'vk', 'telegram', 'whatsapp', 'email']) {
    if (id === 'phone') {
      fields.phone = settingsField(contactFields, 'Телефон', config.phone, { type: 'tel', required: true });
      continue;
    }
    const channel = config.contacts.find((item) => item.id === id);
    if (!channel) continue;
    const optional = '';
    contactInputs.set(id, settingsField(contactFields, channel.name + optional, channel.recipient, { type: id === 'email' ? 'email' : 'text' }));
  }
  const offerRows = new Map();
  const offerFields = document.getElementById('occasion-settings');
  const enabled = document.getElementById('show-occasion-discounts');
  enabled.checked = config.occasionDiscounts.enabled;


  const routeRows = new Map();
  const otherFields = document.getElementById('other-occasion-settings');
  const percentOptions = { type: 'number', min: '0', max: '100', step: '0.01', required: true };
  const otherPercent = settingsField(otherFields, 'Другой повод (индивидуальный), скидка %', config.occasionDiscounts.other.percent, percentOptions);
  const otherGreeting = settingsField(otherFields, 'Шаблон поздравления для другого повода', config.occasionDiscounts.other.greeting, { multiline: true });

  function addRoute(route) {
    const row = document.createElement('div');
    row.className = 'route-row fields';
    const name = settingsField(row, 'Название маршрута', route.name, { multiline: true, required: true });
    const minutes = settingsField(row, 'Время маршрута (мин)', route.minutes, { type: 'number', min: 1, required: true });
    const prices = new Map();
    const grid = document.createElement('div');
    grid.className = 'fields route-prices';
    row.append(grid);
    function refresh() {
      const values = new Map(Array.from(prices, ([id, field]) => [id, field.value]));
      grid.replaceChildren();
      prices.clear();
      for (const a of config.fleet) {
        const unit = a.billing === 'passenger' ? 'за пассажира' : 'за борт';
        prices.set(a.id, settingsField(grid, a.name + ', ₽ ' + unit, values.get(a.id) ?? route.prices[a.id] ?? '', { type: 'number', min: 0, step: '0.01', required: true }));
      }
    }
    refresh();
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Удалить маршрут';
    remove.addEventListener('click', () => {
      routeRows.delete(route.id);
      row.remove();
      preview();
    });
    row.append(remove);
    document.getElementById('route-settings').append(row);
    routeRows.set(route.id, { refresh, read: () => ({
      id: route.id, name: name.value.trim() || route.name, minutes: minutes.validity.valid ? minutes.valueAsNumber : route.minutes,
      prices: Object.fromEntries(Array.from(prices, ([id, field]) => [id, field.validity.valid ? field.valueAsNumber : route.prices[id]]))
    }) });
    return name;
  }

  approvedRoutes(config.routes).forEach(addRoute);
  document.getElementById('add-route').addEventListener('click', () => {
    addRoute({ id: 'route-' + Date.now(), name: '', minutes: 30, prices: {} }).focus();
  });

  function addOffer(offer) {
    const row = document.createElement('div');
    row.className = 'offer-row fields';
    const name = settingsField(row, 'Название повода', offer.name, { required: true });
    const greeting = settingsField(row, 'Шаблон поздравления', offer.greeting ?? config.occasionDiscounts.other.greeting, { multiline: true });
    const percent = settingsField(row, 'Скидка, %', offer.percent, {
      type: 'number', min: '0', max: '100', step: '0.01', required: true
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Удалить повод';
    remove.addEventListener('click', () => {
      offerRows.delete(offer.id);
      row.remove();
      preview();
    });
    row.append(remove);
    offerFields.append(row);
    offerRows.set(offer.id, () => ({ id: offer.id, name: name.value.trim() || offer.name, percent: percent.validity.valid ? percent.valueAsNumber : offer.percent, greeting: greeting.value.trim() }));
    return name;
  }

  config.occasionDiscounts.offers.forEach(addOffer);
  document.getElementById('add-occasion').addEventListener('click', () => {
    addOffer({ id: 'offer-' + Date.now() + '-' + Math.random().toString(36).slice(2), name: '', percent: 0 }).focus();
  });

  function preview() {
    config.legal = Object.fromEntries(Array.from(legalInputs, ([key, input]) => [key, input.value.trim()])
      .filter(([, value]) => value));
    Object.assign(config, Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.value.trim()])));
    config.contacts.forEach((channel) => { channel.recipient = contactInputs.get(channel.id)?.value.trim() ?? channel.recipient; });
    config.routes = Array.from(routeRows.values(), row => row.read()).filter(route => route.name).concat(individual);
    config.occasionDiscounts = { enabled: enabled.checked, other: { percent: otherPercent.validity.valid ? otherPercent.valueAsNumber : config.occasionDiscounts.other.percent, greeting: otherGreeting.value.trim() }, offers: Array.from(offerRows.values(), (read) => read()).filter(offer => offer.name) };

    Object.assign(current, structuredClone(config));
    status.classList.remove('saved');
    status.textContent = 'Изменения видны в виджете, но ещё не сохранены.';
    onUpdate();
  }

  function save() {
    try {
      const oldBackup = localStorage.getItem(backupKey);
      localStorage.setItem(backupKey, JSON.stringify(saved));
      try { localStorage.setItem(storageKey, JSON.stringify(config)); }
      catch (error) {
        if (oldBackup === null) localStorage.removeItem(backupKey);
        else localStorage.setItem(backupKey, oldBackup);
        throw error;
      }
      restore.disabled = false;
      saved = structuredClone(config);
      for (const commit of editors.values()) commit();
      status.textContent = 'Настройки сохранены!';
      status.classList.add('saved');
    } catch {
      status.textContent = 'Настройки не сохранены. Проверьте доступ к хранилищу браузера.'; return;
    }
  }

  function refreshRoutes() {
    routeRows.forEach(row => row.refresh());
    preview();
  }

  const editors = new Map();
  function addRow(aircraft) {
    const summary = document.createElement('p');
    summary.className = 'subtle';
    function describe(a) {
      summary.textContent = [a.type, a.seats + ' мест', 'до ' + a.maxWeight + ' кг',
        ...[15, 30, 60].map(m => m + ' мин — ' + rubles.format(a.rates[m])),
        a.billing === 'passenger' ? 'за пассажира' : 'за борт'].filter(Boolean).join(' · ');
    }
    describe(aircraft);
    const row = document.createElement('fieldset');
    row.className = 'aircraft-settings';
    const legend = document.createElement('legend');
    legend.textContent = aircraft.name || 'Новый борт';
    const grid = document.createElement('div');
    grid.className = 'fields';
    const name = settingsField(grid, 'Название воздушного судна', aircraft.name, { required: true });
    const type = settingsField(grid, 'Тип воздушного судна', aircraft.type);
    const number = (label, value, min, step = '1', max = '') => settingsField(grid, label, value, { type: 'number', required: true, min, max, step });
    const seats = number('Пассажирские кресла', aircraft.seats, 1);
    const maxWeight = number('Максимальный общий вес, кг', aircraft.maxWeight, 0.1, 'any');
    const rates = [15, 30, 60].map((minutes) => number('Цена за ' + minutes + ' мин, ₽', aircraft.rates[minutes], 0, '0.01'));
    const childPolicy = settingsField(grid, 'Правило допуска детей', aircraft.childPolicy, { required: true });
    const discounts = {
      from30: number('Скидка от 30 до 59 минут, %', aircraft.discounts.from30, 0, '0.01', '100'),
      from60: number('Скидка ровно на 60 минут, %', aircraft.discounts.from60, 0, '0.01', '100'),
      over60: number('Скидка более 60 минут, %', aircraft.discounts.over60, 0, '0.01', '100')
    };
    const billing = document.createElement('select');
    billing.add(new Option('За борт', 'aircraft'));
    billing.add(new Option('За пассажира', 'passenger'));
    billing.value = aircraft.billing;
    const billingLabel = document.createElement('label');
    billingLabel.textContent = 'Единица тарифа';
    billingLabel.append(billing);
    grid.append(billingLabel);
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Удалить борт';
    remove.addEventListener('click', () => {
      editors.delete(row);
      row.remove();
      if (config.fleet.some((item) => item.id === aircraft.id)) {
        config.fleet = config.fleet.filter((item) => item.id !== aircraft.id);
        refreshRoutes();
      }
    });
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.className = 'secondary';
    edit.textContent = 'Изменить';

    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'primary';
    apply.textContent = 'Готово';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'secondary';
    cancel.textContent = 'Отменить';
    const inputs = [...grid.querySelectorAll('input, select')];
    let isNew = !aircraft.name;
    let original = inputs.map((input) => input.value);

    function showEditor(open) {
      grid.hidden = apply.hidden = cancel.hidden = !open;
      edit.hidden = remove.hidden = open;
      // Validate each aircraft before adding it to the draft.
      inputs.forEach((input) => { input.disabled = !open; });
      if (open) name.focus();
    }

    edit.addEventListener('click', () => showEditor(true));
    cancel.addEventListener('click', () => {
      if (isNew) {
        config.fleet = config.fleet.filter(a => a.id !== aircraft.id);
        editors.delete(row);
        refreshRoutes();
        row.remove();
        document.getElementById('add-aircraft').focus();
        return;
      }
      inputs.forEach((input, index) => { input.value = original[index]; input.setCustomValidity(''); });
      updateAircraft();
      preview();
      showEditor(false);
      edit.focus();
    });
    function updateAircraft() {
      if (!inputs.every(input => input.validity.valid)) return;
      const updated = {
        id: aircraft.id, name: name.value.trim(), type: type.value.trim(), billing: billing.value,
        seats: seats.valueAsNumber, maxWeight: maxWeight.valueAsNumber, childPolicy: childPolicy.value.trim(),
        discounts: Object.fromEntries(Object.entries(discounts).map(([key, input]) => [key, input.valueAsNumber])),
        rates: Object.fromEntries([15, 30, 60].map((minutes, index) => [minutes, rates[index].valueAsNumber]))
      };
      const index = config.fleet.findIndex((item) => item.id === aircraft.id);
      if (index === -1) config.fleet.push(updated);
      else config.fleet[index] = updated;
      legend.textContent = updated.name;
      describe(updated);
      routeRows.forEach(route => route.refresh());
    }
    function commit() {
      original = inputs.map(input => input.value);
      isNew = false;
      showEditor(false);
    }
    editors.set(row, commit);
    grid.addEventListener('input', updateAircraft);
    apply.addEventListener('click', () => {
      if (!inputs.every(input => input.reportValidity())) return;
      updateAircraft();
      commit();
      preview();
      edit.focus();
    });
    row.append(legend, summary, grid, edit, remove, apply, cancel);
    fleetFields.append(row);
    showEditor(!aircraft.name);
    return name;
  }

  config.fleet.forEach(addRow);
  document.getElementById('add-aircraft').addEventListener('click', () => {
    addRow({ id: 'aircraft-' + Date.now() + '-' + Math.random().toString(36).slice(2), name: '', type: '', seats: 1, maxWeight: 100, rates: { 15: 0, 30: 0, 60: 0 }, discounts: { from30: 0, from60: 0, over60: 0 }, childPolicy: '', billing: 'aircraft' }).focus();
  });
  form.addEventListener('input', event => {
    const field = event.target;
    if (field.required && ['text', 'textarea'].includes(field.type)) {
      field.setCustomValidity(field.value.trim() ? '' : 'Заполните поле.');
    }
    preview();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    preview();
    save();
  });
}


