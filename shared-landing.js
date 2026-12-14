'use strict';

const {name: PRODUCT, id: PRODUCT_ID, unitPrice: UNIT_PRICE, photos} =
  JSON.parse(document.querySelector('#product-config').textContent);
const MAX_QUANTITY = 99;
const ORDER_ENDPOINT = window.ANNHIEN_ORDER_ENDPOINT || '';
const money = new Intl.NumberFormat('vi-VN', {style: 'currency', currency: 'VND'});
const formatted = value => money.format(value).replace(/\s/g, '');
const quantityOf = input => Math.min(MAX_QUANTITY, Math.max(1, Math.trunc(Number(input.value)) || 1));
const popup = document.querySelector('#quick-buy');
const photo = document.querySelector('#photo-dialog');
const thankYou = document.querySelector('#order-thank-you');
const template = document.querySelector('#order-template');
const formByLocation = new Map();
const orderAttempts = new WeakMap();
let orderInProgress = false;
const sticky = document.querySelector('.sticky-buy');
let quantity = 1;

function syncQuantity(value, editedInput) {
  quantity = value;
  for (const form of formByLocation.values()) {
    const input = form.elements.quantity;
    if (input !== editedInput) input.value = quantity;
    form.querySelector('output').value = formatted(quantity * UNIT_PRICE);
    form.querySelector('[data-step="-1"]').disabled = quantity === 1;
    form.querySelector('[data-step="1"]').disabled = quantity === MAX_QUANTITY;
  }
}

async function submitOrder(event) {
  event.preventDefault();
  const form = event.currentTarget;
  if (orderInProgress) return;
  const {fullName, phone, address, note, quantity: amount} = form.elements;
  const normalizedPhone = phone.value.replace(/[\s.()-]/g, '');
  phone.setCustomValidity(/^(?:0|\+84)[35789]\d{8}$/.test(normalizedPhone) ? '' : 'Vui lòng nhập số điện thoại di động Việt Nam hợp lệ.');
  fullName.setCustomValidity(fullName.value.trim() ? '' : 'Vui lòng nhập tên người nhận.');
  address.setCustomValidity(address.value.trim() ? '' : 'Vui lòng nhập địa chỉ nhận hàng.');
  if (!form.reportValidity()) return;
  const status = form.querySelector('.form-status');
  const count = quantityOf(amount);
  if (!ORDER_ENDPOINT) {
    status.textContent = 'Vui lòng gọi An Nhiên qua số 0348983201 để đặt vòng.';
    status.focus();
    return;
  }
  const source = new URL(location.href);
  source.hash = '';
  for (const key of [...source.searchParams.keys()]) {
    if (!/^(utm_[a-z0-9_]+|fbclid|gclid|ttclid|campaign_id|ad_id|adset_id)$/i.test(key)) {
      source.searchParams.delete(key);
    }
  }
  const order = {
    productId: PRODUCT_ID,
    fullName: fullName.value.trim(),
    phone: normalizedPhone,
    address: address.value.trim(),
    note: note?.value.trim() ?? '',
    quantity: count,
    sourceUrl: source.href,
    formSource: form.closest('[data-form-host]').dataset.formHost,
  };
  const payloadKey = JSON.stringify(order);
  let attempt = orderAttempts.get(form);
  if (attempt?.key !== payloadKey) {
    attempt = {key: payloadKey, id: crypto.randomUUID()};
    orderAttempts.set(form, attempt);
  }
  orderInProgress = true;
  for (const orderForm of formByLocation.values()) orderForm.querySelector('.submit').disabled = true;
  status.textContent = 'Đang gửi đơn hàng…';
  try {
    const response = await fetch(ORDER_ENDPOINT, {
      method: 'POST',
      credentials: 'omit',
      headers: {'Content-Type': 'text/plain;charset=UTF-8'},
      body: JSON.stringify({...order, requestId: attempt.id}),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true || result.code !== 'RECORDED') throw Error('Order not recorded');
    orderAttempts.delete(form);
    form.reset();
    syncQuantity(1);
    status.textContent = 'An Nhiên đã nhận đơn. Bạn sẽ được liên hệ qua số điện thoại đã điền để xác nhận.';
  } catch {
    status.textContent = 'Chưa xác nhận được đơn hàng. Bạn có thể gửi lại hoặc gọi 0348983201.';
    status.focus();
    return;
  } finally {
    orderInProgress = false;
    for (const orderForm of formByLocation.values()) orderForm.querySelector('.submit').disabled = false;
  }

  if (thankYou) {
    if (popup.open) popup.close();
    thankYou.showModal();
  } else {
    status.focus();
  }
}

for (const host of document.querySelectorAll('[data-form-host]')) {
  const form = template.content.firstElementChild.cloneNode(true);
  const locationName = host.dataset.formHost;
  if (locationName === 'popup') form.querySelector('[data-note]').remove();
  const orderPhone = form.querySelector('[data-order-phone]');
  if (orderPhone) orderPhone.hidden = Boolean(ORDER_ENDPOINT);
  host.append(form);
  formByLocation.set(locationName, form);
  form.querySelector('output').setAttribute('for', 'quantity-' + locationName);
  const input = form.elements.quantity;
  input.id = 'quantity-' + locationName;
  form.querySelectorAll('[data-step]').forEach(button => button.addEventListener('click', () => {
    syncQuantity(Math.min(MAX_QUANTITY, Math.max(1, quantityOf(input) + Number(button.dataset.step))));
  }));
  input.addEventListener('input', () => syncQuantity(quantityOf(input), input));
  input.addEventListener('change', () => syncQuantity(quantityOf(input)));
  form.addEventListener('input', event => event.target.setCustomValidity?.(''));
  form.addEventListener('submit', submitOrder);
}
syncQuantity(1);

for (const button of document.querySelectorAll('[data-buy]')) {
  button.addEventListener('click', () => {
    popup.showModal();
    popup.querySelector('input').focus();
  });
}
const mainPhoto = document.querySelector('#main-photo');
const displayedPhoto = mainPhoto.querySelector('img');
const productAlt = displayedPhoto.alt;
const photoThumbnails = document.querySelector('#photo-thumbnails');
const enlargedPhoto = photo.querySelector('img');
const photoPosition = document.querySelector('#photo-position');
const sourceFor = index => 'assets/' + photos[index] + '.webp';
let selectedPhoto = 0;
let zoomedPhoto = 0;

function showEnlarged(index) {
  zoomedPhoto = (index + photos.length) % photos.length;
  enlargedPhoto.src = sourceFor(zoomedPhoto);
  enlargedPhoto.alt = PRODUCT + ', ảnh ' + (zoomedPhoto + 1);
  photoPosition.textContent = (zoomedPhoto + 1) + ' / ' + photos.length;
}

function openGallery() {
  showEnlarged(selectedPhoto);
  photo.showModal();
}

const visiblePhotoCount = Number(photoThumbnails.dataset.visibleCount) || 5;
for (const [index] of photos.slice(0, visiblePhotoCount).entries()) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', 'Chọn ảnh ' + (index + 1));
  button.setAttribute('aria-pressed', String(index === selectedPhoto));
  const thumbnail = document.createElement('img');
  thumbnail.src = sourceFor(index);
  thumbnail.alt = '';
  if (index !== 0) thumbnail.loading = 'lazy';
  button.append(thumbnail);
  button.addEventListener('click', () => {
    photoThumbnails.children[selectedPhoto].setAttribute('aria-pressed', 'false');
    selectedPhoto = index;
    button.setAttribute('aria-pressed', 'true');
    displayedPhoto.src = sourceFor(index);
    displayedPhoto.alt = index === 0 ? productAlt : PRODUCT + ', ảnh ' + (index + 1);
  });
  photoThumbnails.append(button);
}
mainPhoto.addEventListener('click', openGallery);
document.querySelector('#view-all').addEventListener('click', openGallery);
for (const button of photo.querySelectorAll('[data-photo-step]')) {
  button.addEventListener('click', () => showEnlarged(zoomedPhoto + Number(button.dataset.photoStep)));
}
photo.addEventListener('keydown', event => {
  const step = {ArrowLeft: -1, ArrowRight: 1}[event.key];
  if (!step) return;
  event.preventDefault();
  showEnlarged(zoomedPhoto + step);
});

for (const dialog of [popup, photo, thankYou].filter(Boolean)) {
  dialog.querySelector('[data-close]').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target !== dialog) return;
    const {top, right, bottom, left} = dialog.getBoundingClientRect();
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) dialog.close();
  });
}

const orderSection = document.querySelector('#dat-hang');
for (const link of document.querySelectorAll('.pulse[href="#dat-hang"]')) {
  link.addEventListener('click', () => {
    const heading = document.querySelector('#order-title');
    heading.tabIndex = -1;
    heading.focus({preventScroll: true});
  });
}
new IntersectionObserver(([entry]) => { sticky.hidden = entry.isIntersecting; }, {threshold: 0.12}).observe(orderSection);
