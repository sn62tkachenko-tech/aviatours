const certificateAircraft = document.getElementById('cert-aircraft');
const certificatePeople = document.getElementById('cert-people');
const certificateDuration = document.getElementById('cert-duration');
const certificateGreeting = document.getElementById('cert-message');
const activationForm = document.getElementById('activation-form');
const activation = activationForm.elements;

function newCertificateNumber() {
  const values = crypto.getRandomValues(new Uint32Array(2));
  const code = Array.from(values, (value) => value.toString(16).padStart(8, '0')).join('').toUpperCase();
  return 'AVIA-' + new Date().getFullYear() + '-' + code;
}

function refreshCertificateFleet() {
  const previous = certificateAircraft.value;
  certificateAircraft.replaceChildren(new Option('Выберите борт', ''));
  for (const aircraft of config.fleet) {
    certificateAircraft.add(new Option([aircraft.name, aircraft.type].filter(Boolean).join(' · '), aircraft.id));
  }
  certificateAircraft.value = config.fleet.some((aircraft) => aircraft.id === previous) ? previous : '';
}

function certificateOffer(value) {
  return value === 'other' ? config.occasionDiscounts.other : config.occasionDiscounts.offers.find((offer) => offer.id === value);
}

function applyCertificateOccasion() {
  byId('custom-occasion-field').hidden = occasion.value !== 'other';
  certificateGreeting.value = certificateOffer(occasion.value)?.greeting ?? '';
  certificateGreeting.dataset.template = certificateGreeting.value;
  edit();
}

function certificateCard() {
  const fields = state.fields;
  const route = routeFor({ value: fields.certificateRoute });
  const offer = certificateOffer(fields.occasion);
  const chosen = config.fleet.find(item => item.id === fields.certificateAircraft);
  certificatePeople.max = chosen?.seats ?? 200;
  byId('cert-capacity').textContent = chosen ? 'На борту до ' + chosen.seats + ' пассажиров.' : '';
  const aircraft = chosen && certificateDuration.validity.valid && certificatePeople.validity.valid && priced(chosen, route) ? chosen : null;
  const minutes = Number(fields.certificateDuration);
  const price = aircraft ? requestPrice(aircraft, route, minutes, certificatePeople.valueAsNumber, fields.occasion) : '';
  return {
    'Запрос': 'Подарочный сертификат',
    'Маршрут': route?.name ?? '',
    'Борт': aircraft ? aircraft.name : '',
    'Длительность': aircraft ? minutes + ' мин' : '',
    'Пассажиры': certificatePeople.value,
    'Повод': fields.occasion === 'other' ? fields.customOccasion.trim() : offer?.name ?? '',
    'Стоимость': price,
    'Имя получателя': fields.recipient.trim(),
    'Текст поздравления': fields.certificateGreeting.trim(),
    'Номер сертификата': state.certificateNumber,
    'Срок действия': '6 месяцев',
    ...clientFields()
  };
}

function renderCertificate(card) {
  byId('cert-name').textContent = card['Имя получателя'] || 'Имя получателя';
  byId('cert-occasion').textContent = card['Повод'];
  byId('cert-greeting').textContent = card['Текст поздравления'];
  byId('cert-flight').textContent = card['Борт'] ? [card['Борт'], card['Длительность'], card['Маршрут']].filter(Boolean).join(' · ') : 'Выберите борт и длительность';
  byId('cert-reference').textContent = card['Номер сертификата'] + ' · Срок действия: 6 месяцев';
  byId('cert-price').textContent = card['Стоимость'];
}

const activationPrice = 'Оплачено по номиналу сертификата (0 ₽ к доплате; доп. опции уточняются с оператором)';

function activationNumber() {
  return activation.reference.value.trim().replace(/^(?:(?:№|N(?:o\.?|(?=\s|\d)))\s*)+/i, '').trim();
}

let previewActivation = false;

function activationReady() {
  return Boolean(activationNumber() && activation.holderContact.value.trim() && activation.holderConsent.checked);
}

function activationCard(number) {
  return {
    'Запрос': number ? 'Активация сертификата № ' + number : 'Активация сертификата',
    'Вопрос оператору': operatorQuestion.value.trim(),
    'Имя владельца сертификата': state.fields.holder.trim(),
    'Телефон, ник или Email': state.fields.holderContact.trim(),
    'Желаемая дата полёта': state.fields.preferredDate.split('-').reverse().join('.'),
    'Фото сертификата': state.fields.attachment ? 'прикреплено (' + state.fields.attachment.name + ')' : '',
    'Канал подтверждения': state.fields.confirmationChannel,
    'Стоимость': activationPrice
  };
}

function renderActivationActions(card, order) {
  if (order.confirmedDate) {
    card.append(element('p', 'Сертификат принят в демо', 'policy'));
    card.append(element('p', 'Демо-статус. Подтверждение готово к отправке в выбранном канале.', 'subtle'));
    const contact = order.card['Телефон, ник или Email'];
    const email = /^[^\s@]+@[^\s@]+$/.test(contact);
    const channel = config.contacts.find((item) => email ? item.id === 'email' : item.name === order.card['Канал подтверждения']);
    const message = 'Здравствуйте' + (order.card['Имя владельца сертификата'] ? ', ' + order.card['Имя владельца сертификата'] : '') + '! Сертификат № ' + order.number +
      ' принят. Дата полёта: ' + order.confirmedDate + '. До встречи!';
    addChannelAction(card, { ...channel, recipient: contact }, order.card, message);
    return;
  }
  const deliveryChannel = config.contacts.find((channel) => channel.id === order.channel) || simulation;
  addChannelAction(card, deliveryChannel, order.card);
  const form = element('form', '', 'activation-form');
  const label = element('label', 'Дата полёта');
  const date = document.createElement('input');
  date.type = 'date';
  date.required = true;
  date.addEventListener('input', () => { order.pendingDate = date.value; });
  date.value = order.pendingDate ?? order.card['Желаемая дата полёта'].split('.').reverse().join('-');
  label.append(date);
  const button = element('button', 'Подтвердить сертификат клиенту', 'primary');
  button.type = 'submit';
  form.append(label, button);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!date.value) return;
    order.confirmedDate = date.value.split('-').reverse().join('.');
    render();
  });
  card.append(form);
}


function bindCertificateForms() {
  byId('activation-price').textContent = activationPrice;
  for (const field of [certificatePeople, certificateAircraft, certificateDuration, certificateGreeting]) field.addEventListener('input', edit);
  occasion.addEventListener('change', applyCertificateOccasion);
  byId('demo-certificate').addEventListener('click', () => {
    certificatePeople.value = 1;
    recipient.value = 'Анна';
    certificateAircraft.value = config.fleet[0]?.id ?? '';
    certificateDuration.value = 45;
    certificateRoute.value = config.routes[0]?.id ?? '';
    occasion.value = config.occasionDiscounts.offers[0]?.id ?? 'other';
    customOccasion.value = 'Окончание ВУЗа';
    if (!clientName.value.trim()) clientName.value = 'Алексей';
    if (!clientContact.value.trim()) clientContact.value = formatClientContact('9000000000');
    applyCertificateOccasion();
  });
  function selectPreview(event) {
    previewActivation = activationForm.contains(event.target);
  }
  for (const type of ['input', 'change', 'click']) {
    byId('certificate').addEventListener(type, selectPreview, true);
  }
  activationForm.addEventListener('input', (event) => {
    if (event.target === activation.holderContact) maskContact(event);
    edit();
  });
  activationForm.addEventListener('change', edit);
  activation.reference.addEventListener('input', () => activation.reference.setCustomValidity(''));
  activation.attachment.addEventListener('change', () => {
    byId('attachment-name').textContent = activation.attachment.files[0]?.name ?? '';
  });
  activationForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const number = activationNumber();
    if (!number) {
      activation.reference.setCustomValidity('Введите номер сертификата.');
      activation.reference.reportValidity();
      return;
    }
    captureFields();
    if (!activationReady()) return;
    submitRequest(activationCard(number), number);
  });
}
