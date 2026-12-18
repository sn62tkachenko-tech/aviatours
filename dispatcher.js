const config = window.clubConfig;
const byId = (id) => document.getElementById(id);
const tabs = Array.from(document.querySelectorAll('.tabs [role="tab"]'));
const people = byId('people');
const duration = byId('duration');
const hasChildren = byId('has-children');
const childrenCount = byId('children-count');
const childrenExact = byId('children-exact');

const recipient = byId('recipient');
const occasion = byId('occasion');

const flightCustom = byId('flight-custom');
const operatorQuestion = byId('operator-question');
const flightOccasion = byId('flight-occasion');
const flightRoute = byId('flight-route');
const certificateRoute = byId('cert-route');
const customOccasion = byId('custom-occasion');


function routeFor(select) {
  return config.routes.find((route) => route.id === select.value);
}


const clientName = byId('client-name');
const clientContact = byId('client-contact');
const consent = byId('client-consent');

function formatClientContact(value) {
  if (!/^(?:[789]|\+7)[\d ()-]*$/.test(value)) return value;
  const digits = value.replace(/\D/g, '');
  const local = /^[78]/.test(digits) ? digits.slice(1) : digits;
  if (local.length > 10) return value;
  const segments = [local.slice(0, 3), local.slice(3, 6), local.slice(6, 8), local.slice(8)];
  return '+7' + (segments[0] ? ' (' + segments[0] : '') +
    (segments[1] ? ') ' + segments[1] : '') +
    (segments[2] ? '-' + segments[2] : '') + (segments[3] ? '-' + segments[3] : '');
}
const channels = byId('channels');
const send = byId('send');
const autoplay = byId('autoplay');
const inbox = byId('inbox');
const rubles = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });

const state = {
  fields: {},
  ages: [],
  selectedId: '',
  activeTab: 'flight',
  delivered: null,
  revising: false,
  phoneReset: false,
  certificateNumber: newCertificateNumber(),

};

const formFields = {
  people, duration, hasChildren, childrenCount, childrenExact,
  flightRoute, certificateRoute, recipient, occasion, customOccasion,
  certificateAircraft, certificateDuration, certificateGreeting,
  clientName, clientContact, consent, channels,
  holder: activation.holder, holderContact: activation.holderContact,
  holderConsent: activation.holderConsent, reference: activation.reference,
  preferredDate: activation.preferredDate, attachment: activation.attachment,
  confirmationChannel: activation.channel
};

function captureFields() {
  for (const [key, field] of Object.entries(formFields)) {
    if (field.type === 'checkbox' || field.type === 'radio') state.fields[key] = field.checked;
    else if (field.type === 'file') state.fields[key] = field.files[0] ?? null;
    else state.fields[key] = field.value;
  }
}


function element(tag, value, className) {
  const node = document.createElement(tag);
  node.textContent = value;
  if (className) node.className = className;
  return node;
}

function setTab(tab, focus = false) {
  for (const candidate of tabs) {
    const active = candidate === tab;
    candidate.setAttribute('aria-selected', String(active));
    candidate.tabIndex = active ? 0 : -1;
    byId(candidate.getAttribute('aria-controls')).hidden = !active;
  }
  state.activeTab = tab.getAttribute('aria-controls');
  if (state.activeTab === 'certificate' && !certificatePeople.dataset.edited && people.validity.valid) {
    certificatePeople.value = passengerCount();
  }
  byId('total').parentElement.hidden = state.activeTab === 'chat';
  render();
  if (focus) tab.focus();
}

tabs.forEach((tab, index) => {
  tab.addEventListener('click', () => setTab(tab));
  tab.addEventListener('keydown', (event) => {
    const next = { ArrowLeft: (index + tabs.length - 1) % tabs.length, ArrowRight: (index + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setTab(tabs[next], true);
  });
});

function exclusions(aircraft) {
  const reasons = [];
  if (!priced(aircraft, routeFor(flightRoute))) reasons.push('цена маршрута не задана');
  if (passengerCount() > aircraft.seats) reasons.push('не хватает мест');
  return reasons;
}

function durationDiscount(aircraft, minutes) {
  if (minutes > 60) return aircraft.discounts.over60;
  if (minutes === 60) return aircraft.discounts.from60;
  if (minutes >= 30) return aircraft.discounts.from30;
  return 0;
}

function priced(aircraft, route) {
  return !route?.prices || Number.isFinite(route.prices[aircraft.id]);
}

function occasionPercent(id) {
  return config.occasionDiscounts.enabled ? certificateOffer(id)?.percent ?? 0 : 0;
}

function requestPrice(aircraft, route, minutes, passengers, offerId) {
  const percent = occasionPercent(offerId);
  const time = durationDiscount(aircraft, minutes);
  const details = [];
  if (percent > 0) details.push(percent + '% по поводу');
  if (time > 0) details.push(time + '% за длительность');
  const amount = quote(aircraft, percent, minutes, passengers, route);
  return rubles.format(amount) + (details.length ? ' (скидка ' + details.join(' и ') + ')' : '');
}

function quote(aircraft, percent = occasionPercent(flightOccasion.value), minutes = duration.valueAsNumber, passengers = passengerCount(), route = routeFor(flightRoute)) {
  const rates = aircraft.rates;
  let amount;
  if (route?.prices) {
    minutes = route.minutes;
    amount = route.prices[aircraft.id];
  } else if (minutes <= 15) amount = rates[15] * minutes / 15;
  else if (minutes <= 30) amount = rates[15] + (rates[30] - rates[15]) * (minutes - 15) / 15;
  else if (minutes < 60) amount = rates[30] + (rates[60] - rates[30]) * (minutes - 30) / 30;
  else amount = rates[60] * minutes / 60;
  const multiplier = aircraft.billing === 'passenger' ? passengers : 1;
  return amount * multiplier * (1 - durationDiscount(aircraft, minutes) / 100) * (1 - percent / 100);
}

function syncRoute(select, input) {
  const route = routeFor(select);
  const fixed = route.id !== 'custom';
  select.previousElementSibling.textContent = route.name;
  if (fixed) {
    if (!input.readOnly) input.dataset.custom = input.value;
    input.value = route.minutes;
  } else if (input.readOnly) input.value = input.dataset.custom ?? '30';
  input.readOnly = fixed;
  if (select === flightRoute) {
    byId('custom-time').hidden = fixed;
    byId('route-time').hidden = !fixed;
    byId('route-time').textContent = fixed ? 'Длительность полёта — ' + route.minutes + ' мин' : '';
  } else byId('cert-hint').hidden = fixed;
}

function finalNote() {
  return 'Окончательная стоимость с учётом всех деталей полёта определяется с оператором. ' + config.phone;
}

function passengerCount() {
  return people.valueAsNumber + childCount();
}

function childCount() {
  if (!hasChildren.checked) return 0;
  if (childrenCount.value !== '4+') return Number(childrenCount.value);
  const count = childrenExact.valueAsNumber;
  return Number.isSafeInteger(count) && count >= 4 && count <= 100 ? count : 0;
}

function childrenSummary() {
  if (!hasChildren.checked) return '';
  const count = childCount();
  if (!count) return 'Количество и возраст уточнить';
  const ages = Array.from({ length: count }, (_, index) => state.ages[index] ?? '');
  const known = ages.filter((age) => age !== '');
  const years = new Intl.ListFormat('ru', { type: 'conjunction' }).format(known);
  const suffix = new Intl.PluralRules('ru').select(Number(known.at(-1)));
  const unit = { one: 'год', few: 'года', many: 'лет', other: 'года' }[suffix];
  const details = known.length ? years + ' ' + unit : 'возраст уточнить';
  return count + ' чел. (' + details + (known.length && known.length < count ? '; часть возрастов уточнить' : '') + ')';
}

function renderChildren() {
  byId('children-options').hidden = !hasChildren.checked;
  byId('many-children').hidden = childrenCount.value !== '4+';
  const wrapper = byId('ages');
  const count = childCount();
  while (wrapper.children.length > count) wrapper.lastElementChild.remove();
  for (let index = wrapper.children.length; index < count; index++) {
    const group = element('div', '', 'child-fields');
    const label = element('label', 'Возраст ' + (index + 1) + '-го ребёнка');
    const input = document.createElement('input');
    Object.assign(input, { type: 'number', min: '0', step: '1', value: state.ages[index] ?? '' });
    input.addEventListener('input', () => {
      state.ages[index] = input.validity.valid ? input.value : '';
      edit();
    });
    label.append(input);
    group.append(label);
    wrapper.append(group);
  }
  edit();
}

const simulation = { id: 'simulation', name: 'Симуляция', recipient: '' };
function destination() {
  if (autoplay.disabled) return simulation;
  const selected = config.contacts.find(c => c.id === channels.value);
  return selected || (clubApp.admin ? simulation : null);
}

function channelLink(channel, text = '') {
  if (!channel) return;
  const contact = channel.recipient.trim();
  const encoded = encodeURIComponent(text);
  const suffix = text ? '?text=' + encoded : '';
  const phone = value => /^[+\d ().-]+$/.test(value) ? value.replace(/\D/g, '').replace(/^8(?=\d{10}$)/, '7').replace(/^9(?=\d{9}$)/, '79') : '';
  const handle = contact.replace(/^@/, '');
  switch (channel.id) {
    case 'email':
      if (/^[^\s@?#&]+@[a-z0-9.-]+\.[a-z]+$/i.test(contact))
        return 'mailto:' + contact + (text ? '?subject=' + encodeURIComponent('Новая заявка на полёт') + '&body=' + encoded : '');
      break;
    case 'whatsapp': {
      const digits = phone(contact.replace(/^(?:https?:\/\/)?wa\.me\//i, '').split('?')[0]);
      if (/^\d{7,15}$/.test(digits)) return 'https://wa.me/' + digits + suffix;
      break;
    }
    case 'telegram': {
      const user = handle.replace(/^(?:https?:\/\/)?(?:www\.)?t\.me\//i, '').split(/[/?#]/)[0];
      if (/^[a-z][\w]{3,31}$/i.test(user)) return 'https://t.me/' + user + suffix;
      if (/^\d{7,15}$/.test(phone(user))) return 'https://t.me/+' + phone(user);
      break;
    }
    case 'max':
    case 'vk': {
      const domain = channel.id === 'max' ? 'max.ru' : 'vk.com';
      const profile = handle.replace(/^https?:\/\//i, '').replace(/^www\./i, '');
      const hosts = channel.id === 'max' ? ['max.ru'] : ['vk.com','vk.ru','vk.me'];
      if (hosts.includes(profile.split('/')[0].toLowerCase()) && profile.includes('/') && !/[\s\\]/.test(profile)) return 'https://' + profile;
      if (/^[\w.-]+$/.test(handle)) return 'https://' + domain + '/' + (channel.id === 'vk' && /^\d+$/.test(handle) ? 'id' : '') + handle;
    }
  }
}

function messageText(card) {
  const type = card['Номер сертификата'] ? 'Сертификат' : card['Запрос'].startsWith('Активация') ? 'Активация сертификата' :
    card['Запрос'] === 'Вопрос оператору' ? 'Вопрос' : 'Полёт';
  const lines = requestLines(card).map(([key, value]) => key ? key + ': ' + value : value);
  return ['Тип: ' + type, 'Клуб: ' + config.name, ...lines].join('\n');
}

async function openChannel(channel, card) {
  const text = messageText(card);
  const link = channelLink(channel, text);
  if (!link) {
    byId('demo-confirmation').showModal();
    return;
  }
  if (link.includes('?text=') && ['telegram', 'whatsapp'].includes(channel.id)) {
    const direct = element('a', '');
    direct.href = link;
    direct.target = '_blank';
    direct.rel = 'noopener noreferrer';
    document.body.append(direct);
    direct.click();
    direct.remove();
    return;
  }
  const dialog = byId('delivery-dialog');
  const status = byId('delivery-status');
  const target = byId('delivery-link');
  const area = byId('delivery-text');
  area.value = text;
  target.hidden = !link;
  target.href = link || '';
  target.referrerPolicy = 'no-referrer';
  target.textContent = link ? 'Открыть ' + channel.name : '';
  if (channel.id === 'email') {
    status.textContent = 'Подтвердите отправку в приложении. Если оно не открылось, воспользуйтесь ссылкой ниже.';
    dialog.showModal();
    target.click();
    return;
  }
  status.textContent = 'Скопируйте заявку и вставьте её в чат диспетчера.';
  dialog.showModal();
  try {
    await navigator.clipboard.writeText(text);
    if (link) status.textContent = 'Заявка скопирована! Нажмите кнопку ниже, чтобы отправить её диспетчеру';
  } catch {
    area.focus();
    area.select();
  }
}

function addChannelAction(card, channel, fields, preparedText) {
  if (!fields) return;
  const text = preparedText ?? messageText(fields);
  const link = channelLink(channel, text);

  const message = element('textarea', text);
  message.value = text;
  message.readOnly = true;
  message.setAttribute('aria-label', 'Готовый текст для копирования');
  message.rows = 3;
  const copy = element('button', preparedText ? 'Скопировать подтверждение' : 'Скопировать заявку', 'secondary');
  copy.type = 'button';
  copy.addEventListener('click', async () => {
    message.focus();
    message.select();
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Текст скопирован';
    } catch {
      copy.textContent = 'Текст выделен для копирования';
    }
  });
  card.append(copy);
  if (!preparedText) card.append(element('p', link ? 'Скопируйте текст для вставки в любой чат или нажмите кнопку ниже для прямой отправки' : 'Скопируйте текст для вставки в любой чат.', 'subtle'));
  if (link) {
    const direct = element('a', 'Открыть в ' + channel.name, 'secondary');
    direct.href = link;
    direct.target = '_blank';
    direct.rel = 'noopener noreferrer';
    card.append(direct);
  }
  card.append(message);
}

function clientFields() {
  return { 'Вопрос оператору': operatorQuestion.value.trim(), 'Имя клиента': state.fields.clientName.trim(), 'Контакт': state.fields.clientContact.trim() };
}

function currentCard(aircraft) {
  const route = routeFor(flightRoute);
  return {
    'Запрос': 'Заявка на полёт',
    'Маршрут': route.name,
    'Борт': aircraft.name,
    'Длительность': duration.valueAsNumber + ' мин',
    'Пассажиры': String(passengerCount()),
    'Взрослые': people.value,
    'Дети': childrenSummary(),
    'Допуск детей': hasChildren.checked ? aircraft.childPolicy : '',
    'Повод': flightOccasion.value === 'other' ? flightCustom.value.trim() : certificateOffer(flightOccasion.value)?.name ?? '',
    'Стоимость': requestPrice(aircraft, route, duration.valueAsNumber, passengerCount(), flightOccasion.value),
    'Город': config.city,
    ...clientFields()
  };
}

// Keep the submitted choices independent of later edits to the client form.
function liveCard(order) {
  const { card, selection } = order;
  if (!selection) return card;
  const aircraft = config.fleet.find(item => item.id === selection.aircraft);
  const route = routeFor({ value: selection.route });
  if (!aircraft || !route || !priced(aircraft, route)) return { ...card, 'Стоимость': 'Уточните у оператора' };
  const minutes = route.minutes ?? selection.minutes;
  return {
    ...card,
    'Маршрут': route.name,
    'Борт': aircraft.name,
    'Длительность': minutes + ' мин',
    'Допуск детей': card['Дети'] ? aircraft.childPolicy : '',
    'Повод': selection.offer === 'other' ? card['Повод'] : certificateOffer(selection.offer)?.name ?? card['Повод'],
    'Стоимость': requestPrice(aircraft, route, minutes, Number(card['Пассажиры']), selection.offer)
  };
}

function requestLines(fields) {
  const lines = [];
  for (const [label, value] of Object.entries(fields)) {
    if (!value) continue;
    lines.push([label, value]);
    if (label === 'Стоимость') lines.push(['', finalNote()]);
  }
  return lines;
}

function renderPhone(draft) {
  const channel = destination() || simulation;
  byId('channel-name').textContent = channel.name;
  const arrived = !state.revising && !state.phoneReset && state.delivered?.channel === channel.id && state.delivered.tab === state.activeTab;
  const fields = state.phoneReset ? null : arrived ? liveCard(state.delivered) : draft;
  const card = element('article', '', arrived ? 'envelope delivered' : 'envelope');
  card.append(element('p', arrived ? '● Доставлено в демо' : 'Предпросмотр заявки', 'eyebrow'));
  card.append(element('h3', fields?.['Запрос']?.startsWith('Активация сертификата №') ? fields['Запрос'] : arrived ? 'Новая заявка' : 'Карточка клиента'));
  if (channel.recipient) card.append(element('p', channel.recipient, 'subtle'));
  if (fields && Object.values(fields).some(Boolean)) {
    const list = element('dl', '');
    for (const [label, value] of requestLines(fields)) {
      if (!label) list.append(element('dd', value, 'subtle price-note'));
      else list.append(element('dt', label), element('dd', value));
    }
    card.append(list);
  } else {
    card.append(element('p', 'После выбора подходящего борта здесь появятся детали заявки.', 'subtle'));
  }
  if (arrived && state.delivered.updated) card.append(element('p', '(Обновлено клиентом)', 'policy'));
  if (arrived && state.delivered.number) renderActivationActions(card, state.delivered);
  else if (arrived) addChannelAction(card, channel, fields);
  if (state.delivered) {
    const navigation = element('div', '', 'quick');
    for (const [label, reset] of [['← Вернуться к текущей заявке', false], ['Новая заявка (сбросить экран)', true]]) {
      const button = element('button', label, 'secondary');
      button.type = 'button';
      button.addEventListener('click', () => {
        state.phoneReset = reset;
        if (reset) state.revising = false;
        if (!reset) {
          channels.value = state.delivered.channel;
          state.revising = false;
          setTab(byId('tab-' + state.delivered.tab));
          return;
        }
        render();
      });
      navigation.append(button);
    }
    card.append(navigation);
  }
  if (!fields?.['Стоимость']) card.append(element('p', finalNote(), 'subtle'));
  inbox.replaceChildren(card);
}

function questionCard() {
  return { 'Запрос': 'Вопрос оператору', ...clientFields() };
}

function render() {
  byId('flight-custom-field').hidden = flightOccasion.value !== 'other';
  const chat = state.activeTab === 'chat';
  syncRoute(flightRoute, duration);
  syncRoute(certificateRoute, certificateDuration);
  captureFields();
  const childrenValid = !hasChildren.checked || childCount() > 0;
  byId('passenger-total').value = people.validity.valid && childrenValid ? passengerCount() : '—';
  const valid = people.validity.valid && duration.validity.valid && childrenValid;
  const matched = valid ? config.fleet.filter((aircraft) => !exclusions(aircraft).length) : [];
  const selected = matched.find((aircraft) => aircraft.id === state.selectedId);
  const fleet = byId('fleet');
  const focusedId = document.activeElement?.dataset.aircraft;
  fleet.replaceChildren();
  for (const aircraft of config.fleet) {
    const available = matched.includes(aircraft);
    const option = element('button', '', 'aircraft');
    option.type = 'button';
    option.dataset.aircraft = aircraft.id;
    option.disabled = !available;
    option.setAttribute('aria-pressed', String(aircraft === selected));
    const label = element('span', aircraft.name);
    const details = (aircraft.type ? aircraft.type + ' · ' : '') + 'до ' + aircraft.seats + ' чел. / ' + aircraft.maxWeight + ' кг';
    label.append(element('small', details));
    if (available && aircraft.childPolicy) label.append(element('small', 'Дети: ' + aircraft.childPolicy.replace(/^Демо:\s*/, '')));
    option.append(label, element('strong', available ? rubles.format(quote(aircraft)) + (aircraft.billing === 'passenger' ? ' всего' : ' за борт') : valid ? exclusions(aircraft).join(', ') : '—'));
    option.addEventListener('click', () => {
      state.selectedId = aircraft.id;
      edit();
    });
    fleet.append(option);
    if (focusedId === aircraft.id && available) option.focus();
  }
  byId('eligibility').textContent = !childrenValid ? 'Число детей должно быть от 1 до 100.' : !valid ? 'Укажите число взрослых и длительность полёта.' : matched.length ? 'Подходит бортов: ' + matched.length + ' из ' + config.fleet.length : 'Нет борта для указанного числа пассажиров.';
  const policy = byId('child-policy');
  policy.hidden = !hasChildren.checked;
  policy.textContent = selected
    ? (selected.childPolicy ? 'Допуск детей · ' + selected.name + ': ' + selected.childPolicy : 'Для ' + selected.name + ' клуб пока не указал правило допуска детей.')
    : 'Выберите борт, чтобы увидеть условия допуска детей.';

  const gift = certificateCard();
  const isGift = state.activeTab === 'certificate';
  byId('total').textContent = isGift ? gift['Стоимость'] || '—' : selected ? rubles.format(quote(selected)) : '—';
  renderCertificate(gift);
  for (const button of document.querySelectorAll('[data-minutes]')) {
    button.setAttribute('aria-pressed', String(Number(button.dataset.minutes) === duration.valueAsNumber));
  }
  const hasContact = Boolean(state.fields.clientName.trim() && state.fields.clientContact.trim());
  const missingReason = !chat && (isGift ? occasion.value === 'other' && !customOccasion.value.trim()
    : flightOccasion.value === 'other' && !flightCustom.value.trim());
  const ready = !missingReason && (chat ? Boolean(operatorQuestion.value.trim())
    : isGift ? Boolean(gift['Борт'] && gift['Имя получателя']) : Boolean(selected));
  send.disabled = !ready || !hasContact || !consent.checked;
  byId('send-hint').textContent = missingReason ? 'Укажите ваш повод.' : chat && !ready ? 'Напишите вопрос оператору.' : !ready ? (isGift ? 'Выберите борт, длительность и укажите имя получателя.' : 'Выберите подходящий борт.') :
    !hasContact ? 'Укажите имя и контакт для связи.' :
    !consent.checked ? 'Для отправки отметьте согласие на обработку персональных данных в блоке контактов.' : '';
  const revisingHere = state.revising && state.delivered?.tab === state.activeTab;
  const completed = Boolean(destination() === simulation && state.delivered && !revisingHere && !state.phoneReset && state.delivered.tab === state.activeTab);
  send.hidden = completed || (revisingHere && Boolean(state.delivered.number));
  send.textContent = revisingHere ? 'Отправить обновлённую заявку' : chat ? 'Отправить вопрос оператору' : 'Отправить заявку';
  byId('send-hint').hidden = completed;
  byId('request-status').textContent = completed ? 'Заявка сформирована и передана диспетчеру' : '';
  byId('edit-request').hidden = !completed;
  byId('activation-hint').textContent = !activation.holderConsent.checked
    ? 'Для активации отметьте согласие на обработку персональных данных в форме активации.'
    : !activationReady() ? 'Укажите номер сертификата и контакт для подтверждения.' : '';
  activationForm.querySelector('button[type=submit]').disabled = !activationReady() || (completed && Boolean(state.delivered.number)) || (revisingHere && !state.delivered.number);
  activationForm.querySelector('button[type=submit]').textContent = revisingHere && state.delivered.number ? 'Отправить обновлённую заявку' : 'Активировать сертификат';
  const draft = chat ? questionCard() : isGift ? (previewActivation ? activationCard(activationNumber()) : gift) : selected ? currentCard(selected) : clientFields();
  renderPhone(draft);
}


function edit() {
  render();
}

function submitRequest(card, number) {
  if (!(number ? activation.holderConsent : consent).checked) {
    render();
    return;
  }
  const channel = destination();
  if (channel !== simulation) {
    openChannel(channel, card);
    return;
  }
  showSimulation(card, number);
}

function showSimulation(card, number) {
  const updated = Boolean(state.revising && state.delivered?.tab === state.activeTab &&
    Boolean(state.delivered.number) === Boolean(number));
  const gift = state.activeTab === 'certificate';
  const selection = number || state.activeTab === 'chat' ? null : {
    aircraft: gift ? certificateAircraft.value : state.selectedId,
    route: gift ? certificateRoute.value : flightRoute.value,
    minutes: gift ? certificateDuration.valueAsNumber : duration.valueAsNumber,
    offer: gift ? occasion.value : flightOccasion.value
  };
  state.delivered = { channel: channels.value, card, number, tab: state.activeTab, updated, selection };
  state.revising = false;
  state.phoneReset = false;
  render();
}

function deliver() {
  const selected = config.fleet.find((aircraft) => aircraft.id === state.selectedId);
  if (send.disabled || send.hidden) return;
  if (state.activeTab === 'chat') return submitRequest(questionCard());
  const isNewCertificate = state.activeTab === 'certificate' && !state.revising &&
    state.delivered?.card['Номер сертификата'] === state.certificateNumber;
  if (isNewCertificate) state.certificateNumber = newCertificateNumber();
  captureFields();
  submitRequest(state.activeTab === 'certificate' ? certificateCard() : currentCard(selected));
}

byId('edit-request').addEventListener('click', () => {
  state.revising = true;
  previewActivation = Boolean(state.delivered.number);
  if (state.delivered.number) activation.reference.focus();
  else clientName.focus();
  render();
});

function updateClub() {
  updateDocuments();
  channels.value = config.delivery;
  clubApp.generate(config);
  refreshCertificateFleet();
  for (const select of [flightRoute, certificateRoute]) {
    const previous = select.value;
    if (!select.parentElement.classList.contains('route-select')) {
      const wrap = element('span', '', 'route-select');
      select.before(wrap);
      wrap.append(element('span', '', 'route-title'), select);
    }
    select.replaceChildren(...config.routes.map(route => new Option(route.name, route.id)));
    select.value = routeFor({ value: previous }) ? previous : config.routes[0].id;
  }
  for (const note of document.querySelectorAll('.final-note')) note.textContent = finalNote();
  for (const hint of document.querySelectorAll('.custom-hint')) {
    hint.textContent = 'Маршрут полёта обсуждается с оператором. Для определения ориентировочной стоимости полёта выберите тип ВС и время полёта';
  }
  const discounts = config.occasionDiscounts;
  byId('discount-hint').textContent = discounts.enabled
    ? 'Выберите воздушное судно ниже, чтобы увидеть стоимость. В зависимости от продолжительности полёта или по особому поводу возможна скидка — финальный расчёт подтвердит оператор'
    : 'Выберите воздушное судно ниже, чтобы увидеть итоговую стоимость полёта';
  for (const select of [flightOccasion, occasion]) {
    const previous = select.value;
    select.replaceChildren(new Option(select === occasion ? 'Выберите повод' : 'Без повода', ''));
    for (const offer of discounts.offers) select.add(new Option(offer.name, offer.id));
    select.add(new Option('Другой повод', 'other'));
    if (certificateOffer(previous)) select.value = previous;
  }
  if (certificateGreeting.value === certificateGreeting.dataset.template) {
    certificateGreeting.value = certificateOffer(occasion.value)?.greeting ?? '';
    certificateGreeting.dataset.template = certificateGreeting.value;
  }
  byId('custom-occasion-field').hidden = occasion.value !== 'other';
  byId('club').textContent = [config.name, config.city].filter(Boolean).join(' · ');
  byId('insurance').textContent = config.insurance;
  for (const note of document.querySelectorAll('[data-club-note]')) note.textContent = config[note.dataset.clubNote];
  renderChatContacts();
  byId('call').href = 'tel:' + config.phone.replace(/[^+\d]/g, '');
  byId('call').textContent = 'Позвонить диспетчеру · ' + config.phone;
  edit();
}

function renderChatContacts() {
  const panel = byId('chat-contacts');
  panel.replaceChildren();
  panel.hidden = false;
  const phone = config.phone.replace(/[^+\d]/g, '');
  if (phone) {
    const call = element('a', 'Позвонить · ' + config.phone, 'secondary');
    call.href = 'tel:' + phone;
    panel.append(call);
  }
  for (const channel of config.contacts) {
    const link = channelLink(channel);
    if (!link) continue;
    const action = element('a', channel.name, 'secondary');
    action.href = link;
    action.target = '_blank';
    action.rel = 'noopener noreferrer';
    panel.append(action);
  }
}

clubApp.bind(config, updateClub);
byId('cancel-login').onclick = () => byId('login-dialog').close();
initSettings(config, updateClub);

for (const channel of config.contacts) channels.add(new Option(channel.name, channel.id));
for (const { question, answer, detail } of config.answers) {
  const item = element('details', '');
  item.setAttribute('name', 'flight-faq');
  item.append(element('summary', question), element('p', answer));
  if (detail) {
    const note = element('p', '', 'subtle');
    note.dataset.clubNote = detail;
    item.append(note);
  }
  byId('faq-list').append(item);
}
const agreement = byId('agreement');
const documentTabs = [...agreement.querySelectorAll('[role="tab"]')];

function selectDocument(active) {
  for (const tab of documentTabs) {
    const selected = tab === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    byId(tab.getAttribute('aria-controls')).hidden = !selected;
  }
  agreement.querySelector('.document-body').scrollTop = 0;
  active.focus();
}

for (const tab of documentTabs) {
  tab.addEventListener('click', () => selectDocument(tab));
  tab.addEventListener('keydown', event => {
    const next = { Home: 0, End: 1, ArrowLeft: 1 - documentTabs.indexOf(tab), ArrowRight: 1 - documentTabs.indexOf(tab) }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    selectDocument(documentTabs[next]);
  });
}

function updateDocuments() {
  const legal = config.legal ?? {};
  byId('legal-identity').textContent = [
    config.name,
    legal.organization || '[Наименование аэроклуба / ИП]',
    'ИНН ' + (legal.inn || '[ИНН]') + ' · ОГРН / ОГРНИП ' + (legal.registration || '[ОГРН / ОГРНИП]'),
    legal.address || '[Юридический / фактический адрес]',
    'Для обращений по персональным данным — ' + (legal.email || '[Email клуба]')
  ].join('\n');
  byId('rules-phone').textContent = 'Телефон диспетчера — ' + config.phone;
}

for (const opener of document.querySelectorAll('[data-open-agreement]')) opener.addEventListener('click', () => {
  updateDocuments();
  agreement.showModal();
  selectDocument(documentTabs[0]);
});
for (const control of [...document.querySelectorAll('[name=child-mode]'), childrenCount, childrenExact]) control.addEventListener('input', renderChildren);
for (const button of document.querySelectorAll('[data-minutes]')) {
  button.addEventListener('click', () => {
    duration.value = button.dataset.minutes;
    edit();
  });
}
for (const field of [operatorQuestion, flightCustom, duration, recipient, flightOccasion, flightRoute, certificateRoute, customOccasion]) field.addEventListener('input', edit);
people.addEventListener('input', edit);
certificatePeople.addEventListener('input', () => { certificatePeople.dataset.edited = 'true'; });
clientName.addEventListener('input', edit);
function maskContact(event) {
  // Leave native deletion and caret behavior intact when editing punctuation.
  if (!event.inputType?.startsWith('delete')) {
    const field = event.target;
    const atEnd = field.selectionEnd === field.value.length;
    const value = formatClientContact(field.value);
    if (atEnd && field.value !== value) field.value = value;
  }
}

clientContact.addEventListener('input', (event) => {
  maskContact(event);
  edit();
});
bindCertificateForms();
consent.addEventListener('change', edit);
channels.addEventListener('change', () => {
  const select = byId('delivery');
  select.value = channels.value;
  select.dispatchEvent(new Event('input', { bubbles: true }));
});
send.addEventListener('click', deliver);

autoplay.addEventListener('click', () => {
  const stage = byId('demo-stage');
  const controls = byId('widget-controls');
  autoplay.disabled = true;
  const previousChannel = channels.value;
  channels.value = 'simulation';
  controls.inert = true;
  channels.disabled = true;
  state.delivered = null;
  state.selectedId = '';
  duration.value = 30;
  state.revising = false;
  state.phoneReset = false;
  document.querySelector('[name=child-mode]:not([id])').checked = true;
  byId('settings').inert = true;
  hasChildren.checked = false;
  renderChildren();
  people.value = '';
  recipient.value = '';
  operatorQuestion.value = flightOccasion.value = flightCustom.value = '';
  occasion.value = '';
  setTab(byId('tab-flight'));
  stage.textContent = '1/5 · Клиент открывает подбор';
  render();

  setTimeout(() => {
    people.value = 2;
    renderChildren();
    stage.textContent = '2/5 · Проверяем места';
    render();
  }, 1000);

  setTimeout(() => {
    const aircraft = config.fleet.find((item) => item.id === 'r44' && !exclusions(item).length)
      ?? config.fleet.find((item) => !exclusions(item).length);
    state.selectedId = aircraft?.id ?? '';
    stage.textContent = aircraft ? '3/5 · Выбран ' + aircraft.name : '3/5 · Подходящего борта нет';
    render();
  }, 2000);

  setTimeout(() => {
    state.certificateNumber = newCertificateNumber();
    certificatePeople.value = passengerCount();
    certificateAircraft.value = state.selectedId;
    certificateDuration.value = duration.value;
    certificateGreeting.value = 'Желаю вам ярких впечатлений и прекрасного полёта!';
    setTab(byId('tab-certificate'));
    recipient.value = 'Анна';


    occasion.value = config.occasionDiscounts.offers[0]?.id ?? '';
    certificateRoute.value = flightRoute.value;
    if (occasion.value) applyCertificateOccasion();
    stage.textContent = '4/5 · Готовим сертификат и карточку';
    render();
  }, 3200);

  setTimeout(() => {
    // The automatic tour only displays a local example.
    const demo = certificateCard();
    if (demo['Борт']) showSimulation({ ...demo, 'Имя клиента': 'Алексей', 'Контакт': 'Демо' });
    stage.textContent = state.delivered ? '5/5 · Карточка доставлена на демо-телефон' : '5/5 · Доставка недоступна без подходящего борта';
    controls.inert = false;
    byId('settings').inert = false;
    channels.disabled = false;
    if (previousChannel !== 'simulation') { channels.value = previousChannel; render(); }
    autoplay.disabled = false;
  }, 5000);
});

updateClub();




