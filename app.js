(() => {
  'use strict';

  const NPD_ANNUAL_LIMIT = 2400000;
  const STORAGE_KEY = 'npd_docs_profile_v1';
  const COOKIE_KEY = 'npd_docs_cookie_ok_v1';
  const CFG = window.NPD_DOCS_CONFIG || {};
  const YM_COUNTER_ID = Number(CFG.ymCounterId) || 0;
  let ymLoaded = false;
  let taxRate = 4;
  let calcMode = 'gross';
  let docView = 'invoice';

  const $ = (id) => document.getElementById(id);

  function initMetrika() {
    if (!YM_COUNTER_ID || ymLoaded) return;
    ymLoaded = true;
    (function (m, e, t, r, i, k, a) {
      m[i] = m[i] || function () { (m[i].a = m[i].a || []).push(arguments); };
      m[i].l = 1 * new Date();
      k = e.createElement(t);
      a = e.getElementsByTagName(t)[0];
      k.async = 1;
      k.src = r;
      a.parentNode.insertBefore(k, a);
    })(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js', 'ym');
    window.ym(YM_COUNTER_ID, 'init', {
      clickmap: true,
      trackLinks: true,
      accurateTrackBounce: true
    });
  }

  function trackGoal(name, params) {
    if (!YM_COUNTER_ID || typeof window.ym !== 'function') return;
    try {
      window.ym(YM_COUNTER_ID, 'reachGoal', name, params || {});
    } catch {
      // Ignore analytics errors
    }
  }

  function toLocalIsoDate(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function fmtRub(value) {
    const rounded = Math.round(Number(value) || 0);
    return rounded.toLocaleString('ru-RU') + ' ₽';
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDateRu(iso) {
    if (!iso) return '___.___.______';
    const [y, m, d] = iso.split('-');
    if (!y || !m || !d) return iso;
    return `${d}.${m}.${y}`;
  }

  // Save/restore non-sensitive form fields locally (never leaves browser)
  const SAVE_IDS = ['doc-seller', 'doc-seller-inn', 'doc-city', 'doc-requisites'];

  function loadSavedProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      SAVE_IDS.forEach((id) => {
        if (typeof data[id] === 'string' && $(id)) {
          $(id).value = data[id];
        }
      });
    } catch {
      // Ignore storage errors
    }
  }

  function saveProfile() {
    try {
      const data = {};
      SAVE_IDS.forEach((id) => {
        if ($(id)) data[id] = $(id).value;
      });
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage errors
    }
  }

  // Tabs (skip navigation links pointing to separate SEO pages)
  function activateTab(target) {
    document.querySelectorAll('.tab-btn[data-tab]').forEach((b) => {
      const active = b.dataset.tab === target;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.panel').forEach((p) => {
      p.classList.toggle('is-active', p.id === `panel-${target}`);
    });
    if (target === 'docs') {
      updateDocsPreview();
    }
  }

  document.querySelectorAll('button.tab-btn[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.tab;
      activateTab(target);
      trackGoal('tab_switch', { tab: target });
    });
  });

  // Preset chips
  function syncPresetChips(selector, value) {
    document.querySelectorAll(selector).forEach((chip) => {
      const v = Number(chip.dataset.presetNpd || chip.dataset.presetDoc);
      chip.classList.toggle('is-active', v === Number(value));
    });
  }

  document.querySelectorAll('[data-preset-npd]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const val = Number(chip.dataset.presetNpd);
      $('npd-amount').value = val;
      $('doc-sum').value = val;
      syncPresetChips('[data-preset-npd]', val);
      syncPresetChips('[data-preset-doc]', val);
      updateNpdCalc();
      updateDocsPreview();
    });
  });

  document.querySelectorAll('[data-preset-doc]').forEach((chip) => {
    chip.addEventListener('click', () => {
      const val = Number(chip.dataset.presetDoc);
      $('doc-sum').value = val;
      syncPresetChips('[data-preset-doc]', val);
      updateDocsPreview();
    });
  });

  // Segmented buttons: tax rate
  document.querySelectorAll('[data-rate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      taxRate = Number(btn.dataset.rate);
      document.querySelectorAll('[data-rate]').forEach((b) => b.classList.toggle('is-active', b === btn));
      $('npd-rate-hint').textContent = taxRate === 4
        ? 'Оплата от физлица — ставка 4% (с налоговым вычетом 10 000 ₽ фактически 3%).'
        : 'Оплата от ИП или ООО — ставка 6% (с налоговым вычетом 10 000 ₽ фактически 4%).';
      updateNpdCalc();
    });
  });

  // Segmented buttons: calc mode
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      calcMode = btn.dataset.mode;
      document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('is-active', b === btn));
      updateNpdCalc();
    });
  });

  // Segmented buttons: doc view
  document.querySelectorAll('[data-docview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      docView = btn.dataset.docview;
      document.querySelectorAll('[data-docview]').forEach((b) => b.classList.toggle('is-active', b === btn));
      updateDocsPreview();
    });
  });

  function updateNpdCalc() {
    const amount = Math.max(0, Number($('npd-amount').value) || 0);
    const bonusAvail = Math.min(10000, Math.max(0, Number($('npd-bonus').value) || 0));
    const earned = Math.max(0, Number($('npd-earned').value) || 0);

    const rate = taxRate / 100;
    const reducedRate = taxRate === 4 ? 0.03 : 0.04;
    const discountRate = rate - reducedRate;

    let invoice = 0;
    let bonusUsed = 0;
    let tax = 0;
    let net = 0;

    if (calcMode === 'gross') {
      invoice = amount;
      const baseTax = invoice * rate;
      bonusUsed = Math.min(bonusAvail, invoice * discountRate);
      tax = Math.max(0, baseTax - bonusUsed);
      net = Math.max(0, invoice - tax);
      $('npd-main-label').textContent = 'Вы получите на руки';
      $('npd-main-value').textContent = fmtRub(net);
    } else {
      net = amount;
      const approxWithBonus = net / (1 - reducedRate);
      const maxBonusForApprox = approxWithBonus * discountRate;
      if (bonusAvail >= maxBonusForApprox) {
        invoice = approxWithBonus;
        bonusUsed = maxBonusForApprox;
      } else {
        invoice = (net - bonusAvail) / (1 - rate);
        bonusUsed = bonusAvail;
      }
      invoice = Math.max(0, invoice);
      tax = Math.max(0, invoice - net);
      $('npd-main-label').textContent = 'Выставить заказчику';
      $('npd-main-value').textContent = fmtRub(invoice);
    }

    const effRate = invoice > 0 ? ((tax / invoice) * 100).toFixed(1).replace('.', ',') + '%' : `${taxRate}%`;
    $('npd-invoice-sum').textContent = fmtRub(invoice);
    $('npd-tax-sum').textContent = fmtRub(tax);
    $('npd-effective-rate').textContent = effRate;
    $('npd-bonus-used').textContent = fmtRub(bonusUsed);

    const totalYear = earned + invoice;
    const left = Math.max(0, NPD_ANNUAL_LIMIT - totalYear);
    const pct = Math.min(100, (totalYear / NPD_ANNUAL_LIMIT) * 100);
    const pctLabel = Math.min(999, (totalYear / NPD_ANNUAL_LIMIT) * 100).toFixed(1).replace('.', ',');
    $('npd-limit-left').textContent = fmtRub(left);
    const bar = $('npd-limit-bar');
    bar.style.width = `${Math.max(2, pct)}%`;
    bar.classList.toggle('is-warn', pct >= 75 && pct < 100);
    bar.classList.toggle('is-over', totalYear > NPD_ANNUAL_LIMIT);

    const note = $('npd-limit-note');
    if (totalYear > NPD_ANNUAL_LIMIT) {
      note.textContent = `Внимание: ${fmtRub(totalYear)} из 2 400 000 ₽ (${pctLabel}%). Лимит превышен — нужен переход на ИП (УСН).`;
    } else if (pct >= 75) {
      note.textContent = `После оплаты: ${fmtRub(totalYear)} из 2 400 000 ₽ (${pctLabel}%). Заранее сравните тарифы РКО ниже.`;
    } else {
      note.textContent = `После этой оплаты: ${fmtRub(totalYear)} из 2 400 000 ₽ (${pctLabel}%).`;
    }

    const rkoBtn = $('btn-rko-hint');
    if (rkoBtn) {
      const showRko = pct >= 75 || taxRate === 6;
      rkoBtn.hidden = !showRko;
      if (totalYear > NPD_ANNUAL_LIMIT) {
        rkoBtn.textContent = 'Лимит превышен — сравнить счета ИП и РКО ↓';
      } else if (pct >= 75) {
        rkoBtn.textContent = `Уже ${pctLabel}% лимита — сравнить РКО для ИП ↓`;
      } else if (taxRate === 6) {
        rkoBtn.textContent = 'Работаете с ИП/ООО? Сравнить счета РКО ↓';
      }
    }

    return Math.round(invoice);
  }

  $('npd-amount').addEventListener('input', () => {
    const val = Number($('npd-amount').value) || 0;
    syncPresetChips('[data-preset-npd]', val);
    const inv = updateNpdCalc();
    $('doc-sum').value = inv;
    syncPresetChips('[data-preset-doc]', inv);
  });

  ['npd-bonus', 'npd-earned'].forEach((id) => {
    $(id).addEventListener('input', updateNpdCalc);
  });

  $('btn-to-docs').addEventListener('click', () => {
    const invoiceSum = updateNpdCalc();
    $('doc-sum').value = invoiceSum;
    syncPresetChips('[data-preset-doc]', invoiceSum);
    updateDocsPreview();
    trackGoal('to_docs_from_calc', { sum: invoiceSum });
    const docsTabBtn = document.querySelector('button.tab-btn[data-tab="docs"]');
    if (docsTabBtn) {
      docsTabBtn.click();
    } else {
      activateTab('docs');
      const panel = $('panel-docs');
      if (panel) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  if ($('btn-rko-hint')) {
    $('btn-rko-hint').addEventListener('click', () => {
      trackGoal('cpa_click', { source: 'calc_hint' });
      const target = $('cpa-section');
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }

  // Docs generator (A4-style blank)
  function updateDocsPreview() {
    const num = escapeHtml($('doc-num').value || '1');
    const date = escapeHtml(formatDateRu($('doc-date').value));
    const seller = escapeHtml($('doc-seller').value || 'Исполнитель');
    const sellerInn = escapeHtml($('doc-seller-inn').value || '—');
    const city = escapeHtml($('doc-city').value || 'Москва');
    const buyer = escapeHtml($('doc-buyer').value || 'Заказчик');
    const buyerInn = escapeHtml($('doc-buyer-inn').value || '—');
    const service = escapeHtml($('doc-service').value || 'Оказание услуг');
    const sum = fmtRub($('doc-sum').value);
    const req = escapeHtml($('doc-requisites').value || '—');

    const partiesHtml = `
      <div class="paper-parties">
        <div>
          <b>Исполнитель (НПД)</b>
          ${seller}<br>ИНН ${sellerInn}
        </div>
        <div>
          <b>Заказчик</b>
          ${buyer}<br>ИНН ${buyerInn}
        </div>
      </div>
    `;

    const signHtml = `
      <div class="paper-sign">
        <div><div class="paper-sign-line"></div>Исполнитель: ${seller}</div>
        <div><div class="paper-sign-line"></div>Заказчик: ${buyer}</div>
      </div>
    `;

    const box = $('doc-paper-content');
    if (docView === 'invoice') {
      box.innerHTML = `
        <div class="paper-head-bar">
          <h3>Счёт на оплату № ${num}</h3>
          <span class="paper-meta">от ${date}</span>
        </div>
        ${partiesHtml}
        <p><strong>Реквизиты для оплаты:</strong> ${req}</p>
        <table>
          <thead><tr><th>№</th><th>Услуга / работа</th><th class="right">Сумма</th></tr></thead>
          <tbody><tr><td>1</td><td>${service}</td><td class="right">${sum}</td></tr></tbody>
        </table>
        <div class="paper-total">Итого к оплате: ${sum}</div>
        <p>Без НДС — налог на профессиональный доход (422-ФЗ). Чек из приложения «Мой налог» передаётся после оплаты.</p>
        ${signHtml}
      `;
    } else if (docView === 'act') {
      box.innerHTML = `
        <div class="paper-head-bar">
          <h3>Акт оказанных услуг № ${num}</h3>
          <span class="paper-meta">г. ${city} · ${date}</span>
        </div>
        ${partiesHtml}
        <table>
          <thead><tr><th>Наименование услуги</th><th class="right">Кол-во</th><th class="right">Стоимость</th></tr></thead>
          <tbody><tr><td>${service}</td><td class="right">1</td><td class="right">${sum}</td></tr></tbody>
        </table>
        <div class="paper-total">Итого: ${sum} (без НДС)</div>
        <p>Услуги оказаны в полном объёме и в установленный срок. Заказчик претензий по объёму, качеству и срокам не имеет.</p>
        ${signHtml}
      `;
    } else {
      box.innerHTML = `
        <div class="paper-head-bar">
          <h3>Договор оказания услуг № ${num}</h3>
          <span class="paper-meta">г. ${city} · ${date}</span>
        </div>
        ${partiesHtml}
        <p><strong>1. Предмет договора:</strong> Исполнитель обязуется выполнить для Заказчика: ${service}.</p>
        <p><strong>2. Стоимость и оплата:</strong> ${sum}, без НДС. Оплата по реквизитам: ${req}.</p>
        <p><strong>3. Налоговый статус:</strong> Исполнитель применяет специальный налоговый режим НПД (422-ФЗ), самостоятельно уплачивает налог и передаёт Заказчику чек из «Мой налог». Заказчик не является налоговым агентом.</p>
        <p><strong>4. Сдача-приёмка:</strong> факт оказания услуг подтверждается двусторонним актом.</p>
        ${signHtml}
      `;
    }
  }

  ['doc-num', 'doc-date', 'doc-seller', 'doc-seller-inn', 'doc-city', 'doc-buyer', 'doc-buyer-inn', 'doc-service', 'doc-sum', 'doc-requisites']
    .forEach((id) => {
      const handler = () => {
        if (id === 'doc-sum') {
          syncPresetChips('[data-preset-doc]', Number($('doc-sum').value) || 0);
        }
        if (SAVE_IDS.includes(id)) saveProfile();
        updateDocsPreview();
      };
      $(id).addEventListener('input', handler);
      if (id === 'doc-date') $(id).addEventListener('change', handler);
    });

  if ($('btn-clear-profile')) {
    $('btn-clear-profile').addEventListener('click', () => {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      SAVE_IDS.forEach((id) => {
        if ($(id)) $(id).value = '';
      });
      updateDocsPreview();
      const btn = $('btn-clear-profile');
      const prev = btn.textContent;
      btn.textContent = 'Реквизиты очищены';
      setTimeout(() => { btn.textContent = prev; }, 2000);
    });
  }

  $('btn-print-sample').addEventListener('click', () => {
    trackGoal('print_sample_click', { doc: docView });
    window.print();
  });
  $('btn-print-claim').addEventListener('click', () => {
    trackGoal('print_sample_click', { doc: 'claim' });
    window.print();
  });

  // Claim / penalty calculator
  function updateClaim() {
    const amount = Math.max(0, Number($('claim-amount').value) || 0);
    const rate = Math.max(0, Number($('claim-rate').value) || 0);
    const startVal = $('claim-start').value;
    const endVal = $('claim-end').value;
    const cap = $('claim-cap').checked;

    let days = 0;
    let invalidPeriod = false;
    if (startVal && endVal) {
      const s = new Date(startVal + 'T00:00:00');
      const e = new Date(endVal + 'T00:00:00');
      const diff = Math.round((e - s) / 86400000);
      if (diff < 0) {
        invalidPeriod = true;
        days = 0;
      } else {
        days = diff;
      }
    }

    const warnEl = $('claim-date-warning');
    if (warnEl) warnEl.hidden = !invalidPeriod;

    let penalty = amount * (rate / 100) * days;
    if (cap && penalty > amount) penalty = amount;
    const total = amount + penalty;

    $('claim-days').textContent = String(days);
    $('claim-penalty').textContent = fmtRub(penalty);
    $('claim-total').textContent = fmtRub(total);

    const from = escapeHtml($('claim-from').value || 'Заявитель');
    const to = escapeHtml($('claim-to').value || 'Получатель');
    const reason = escapeHtml($('claim-reason').value || 'Нарушение сроков возврата оплаты');

    $('claim-paper-content').innerHTML = `
      <div class="paper-head-bar">
        <h3>ДОСУДЕБНАЯ ПРЕТЕНЗИЯ</h3>
        <span class="paper-meta">от ${escapeHtml(formatDateRu(endVal))}</span>
      </div>
      <div class="paper-parties">
        <div><b>Кому</b>${to}</div>
        <div><b>От кого</b>${from}</div>
      </div>
      <p><strong>Суть требования:</strong> ${reason}.</p>
      <table>
        <thead><tr><th>Показатель расчёта</th><th class="right">Значение</th></tr></thead>
        <tbody>
          <tr><td>Сумма основного требования</td><td class="right">${fmtRub(amount)}</td></tr>
          <tr><td>Период просрочки (${escapeHtml(formatDateRu(startVal))} — ${escapeHtml(formatDateRu(endVal))})</td><td class="right">${days} дн.</td></tr>
          <tr><td>Неустойка (${escapeHtml(rate)}% в день${cap ? ', с лимитом ЗоЗПП' : ''})</td><td class="right">${fmtRub(penalty)}</td></tr>
        </tbody>
      </table>
      <div class="paper-total">Итого к возврату: ${fmtRub(total)}</div>
      <p>Прошу перечислить указанную сумму в течение <strong>10 календарных дней</strong> с момента получения претензии.</p>
      <div class="paper-sign">
        <div><div class="paper-sign-line"></div>Подпись заявителя: ${from}</div>
        <div><div class="paper-sign-line"></div>Дата: ${escapeHtml(formatDateRu(endVal))}</div>
      </div>
    `;
  }

  ['claim-amount', 'claim-start', 'claim-end', 'claim-rate', 'claim-cap', 'claim-from', 'claim-to', 'claim-reason']
    .forEach((id) => {
      $(id).addEventListener('input', updateClaim);
      if (['claim-start', 'claim-end', 'claim-cap'].includes(id)) {
        $(id).addEventListener('change', updateClaim);
      }
    });

  // Modal helpers
  const modal = $('modal');
  const modalTitle = $('modal-title');
  const modalBody = $('modal-body');

  function openModal(title, html) {
    modalTitle.textContent = title;
    modalBody.innerHTML = html;
    modal.hidden = false;
  }

  function closeModal() {
    modal.hidden = true;
    const okBtn = $('modal-ok');
    if (okBtn) okBtn.disabled = false;
  }

  $('modal-close').addEventListener('click', closeModal);
  $('modal-ok').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.hidden) closeModal();
  });

  // Payment request modal (via message/SBP while YooKassa is being connected, same flow as «Повод»)
  const payContacts = CFG.payContacts || {};
  document.querySelectorAll('[data-pay-title]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rawTitle = btn.dataset.payTitle || 'Чистый PDF';
      const rawPrice = String(btn.dataset.payPrice || '149');
      const title = escapeHtml(rawTitle);
      const price = escapeHtml(rawPrice);
      const orderText = `Здравствуйте! Хочу получить чистый PDF без водяного знака: «${rawTitle}» (${rawPrice} ₽) на «НПД Док».`;
      const email = payContacts.email || owner.email || '';
      const mailHref = email
        ? `mailto:${email}?subject=${encodeURIComponent(`Заявка на чистый PDF (${rawPrice} ₽) — НПД Док`)}&body=${encodeURIComponent(orderText)}`
        : '#';
      const tgHref = payContacts.tg ? `${payContacts.tg}?text=${encodeURIComponent(orderText)}` : '#';
      const vkHref = payContacts.vk || '#';
      const maxHref = payContacts.max || '#';

      trackGoal('pay_click', { title: rawTitle, price: Number(rawPrice) || 0 });
      openModal(`Чистый PDF · ${price} ₽`, `
        <p><strong>${title}</strong> — <strong>${price} ₽</strong> разово (без подписки, чек НПД).</p>
        <p>В бесплатном режиме вы уже можете проверить расчёты и распечатать образец с водяным знаком.</p>
        <label class="consent-row" for="pay-consent">
          <input type="checkbox" id="pay-consent">
          <span>Соглашаюсь с <button type="button" class="link-btn" data-open-legal="offer">Публичной офертой</button> и <button type="button" class="link-btn" data-open-legal="privacy">Политикой конфиденциальности</button> (152-ФЗ).</span>
        </label>
        <p class="modal-pay-note" id="pay-note">Поставьте галочку выше и выберите удобный способ для заявки — пришлём ссылку/QR СБП на ${price} ₽ и чек «Мой налог».</p>
        <div class="prem-channels is-locked" id="pay-channels" aria-disabled="true">
          ${email ? `<a class="btn btn-primary btn-sm" href="${escapeHtml(mailHref)}" data-pay-channel="email">Почта (email)</a>` : ''}
          ${payContacts.vk ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(vkHref)}" target="_blank" rel="noopener noreferrer" data-pay-channel="vk">ВКонтакте</a>` : ''}
          ${payContacts.max ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(maxHref)}" target="_blank" rel="noopener noreferrer" data-pay-channel="max">MAX</a>` : ''}
          ${payContacts.tg ? `<a class="btn btn-outline btn-sm" href="${escapeHtml(tgHref)}" target="_blank" rel="noopener noreferrer" data-pay-channel="tg">Telegram</a>` : ''}
        </div>
        <button type="button" class="btn btn-ghost btn-sm btn-block modal-copy-req" id="pay-copy-req">Скопировать текст заявки</button>
      `);

      const consent = $('pay-consent');
      const channels = $('pay-channels');
      const payNote = $('pay-note');
      const copyBtn = $('pay-copy-req');

      if (consent && channels) {
        consent.addEventListener('change', () => {
          const unlocked = consent.checked;
          channels.classList.toggle('is-locked', !unlocked);
          channels.setAttribute('aria-disabled', String(!unlocked));
        });
        channels.querySelectorAll('[data-pay-channel]').forEach((link) => {
          link.addEventListener('click', (e) => {
            if (!consent.checked) {
              e.preventDefault();
              if (payNote) payNote.textContent = 'Сначала отметьте согласие с офертой и политикой конфиденциальности.';
              return;
            }
            trackGoal(`pay_click_${link.dataset.payChannel}`, { price: Number(rawPrice) || 0 });
          });
        });
      }
      if (copyBtn) {
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(orderText);
            copyBtn.textContent = 'Текст скопирован — вставьте в чат!';
            setTimeout(() => { copyBtn.textContent = 'Скопировать текст заявки'; }, 2000);
          } catch {
            if (payNote) payNote.textContent = orderText;
          }
        });
      }
      modalBody.querySelectorAll('[data-open-legal]').forEach((legalLink) => {
        legalLink.addEventListener('click', (e) => {
          e.preventDefault();
          const item = legalTexts[legalLink.dataset.openLegal];
          if (item) openModal(item.title, item.html);
        });
      });
    });
  });

  // Re-enable modal OK button when opening non-pay modals
  const resetOkBtn = () => {
    if ($('modal-ok')) $('modal-ok').disabled = false;
  };

  // CPA links (from config.js) with advertising marking (erid + sponsored)
  const cpaOffers = CFG.cpaOffers || {};
  document.querySelectorAll('[data-cpa]').forEach((btn) => {
    const bankName = btn.dataset.cpa;
    const offer = cpaOffers[bankName];
    const card = btn.closest('.cpa-card');
    const adMeta = card ? card.querySelector('.ad-meta') : null;

    if (offer && offer.url && /^https?:\/\//i.test(offer.url)) {
      if (adMeta) {
        const adv = offer.advertiser ? `${offer.advertiser} · ` : '';
        const erid = offer.erid ? `erid: ${offer.erid}` : 'erid: [токен ОРД]';
        adMeta.textContent = `Реклама · ${adv}${erid}`;
      }
      const link = document.createElement('a');
      link.className = btn.className;
      link.href = offer.url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer nofollow sponsored';
      link.textContent = btn.textContent;
      link.addEventListener('click', () => {
        trackGoal('cpa_click', { bank: bankName });
      });
      btn.replaceWith(link);
    } else {
      btn.addEventListener('click', () => {
        const bank = escapeHtml(bankName);
        trackGoal('cpa_click', { bank: bankName });
        resetOkBtn();
        openModal(bank, `
          <p>Здесь будет ваша партнёрская ссылка на открытие счёта / РКО в <strong>${bank}</strong>.</p>
          <p>Впишите ссылку и токен <code>erid</code> в файл <code>config.js</code> — кнопка автоматически превратится в маркированную ссылку с <code>rel="noopener noreferrer nofollow sponsored"</code>.</p>
        `);
      });
    }
  });

  // Legal docs (auto-populated from config.js owner block)
  const owner = CFG.owner || {};
  const ownerHtml = (owner.fullName && owner.inn && owner.email)
    ? `<p><strong>Исполнитель:</strong> ${escapeHtml(owner.fullName)}, ИНН ${escapeHtml(owner.inn)}, email: <a href="mailto:${escapeHtml(owner.email)}">${escapeHtml(owner.email)}</a>.</p>`
    : `<p><em>Перед публикацией на домене заполните ФИО, ИНН и контактный email самозанятого в файле <code>config.js</code>.</em></p>`;

  const legalTexts = {
    offer: {
      title: 'Публичная оферта',
      html: `
        <p>Настоящая оферта определяет условия использования сервиса <strong>«НПД Док»</strong>.</p>
        ${ownerHtml}
        <p><strong>Предмет оферты:</strong> сервис предоставляет доступ к онлайн-калькуляторам и шаблонам документов для самостоятельного заполнения. Оплата взимается разово за формирование чистого PDF-файла без водяного знака. После подключения ЮKassa чек формируется автоматически в рамках НПД (422-ФЗ).</p>
        <p><strong>Возврат и поддержка:</strong> по вопросам работы сервиса и возврата до оказания услуги пишите на email исполнителя, указанный выше.</p>
      `
    },
    privacy: {
      title: 'Политика конфиденциальности',
      html: `
        ${ownerHtml}
        <p>В текущей версии все введённые вами реквизиты, суммы и тексты документов обрабатываются <strong>локально в вашем браузере</strong> и не передаются на сервер сервиса.</p>
        <p>После подключения веб-аналитики (Яндекс Метрика) и платёжного шлюза ЮKassa данные статистики собираются только после вашего согласия в cookie-баннере.</p>
        <p>По вопросам обработки и удаления данных (152-ФЗ) обращайтесь на email оператора, указанный выше.</p>
      `
    },
    disclaimer: {
      title: 'Отказ от ответственности',
      html: `
        <p>Калькуляторы и шаблоны документов на сайте носят исключительно информационный и справочный характер и не являются юридической, налоговой или бухгалтерской консультацией.</p>
        <p>Перед отправкой документов контрагенту или в госорганы самостоятельно проверьте реквизиты, суммы и актуальность норм законодательства РФ.</p>
      `
    }
  };

  document.querySelectorAll('[data-legal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = legalTexts[btn.dataset.legal];
      if (item) {
        resetOkBtn();
        openModal(item.title, item.html);
      }
    });
  });

  // Cookie banner (loads Yandex Metrika only after consent)
  const cookieBanner = $('cookie-banner');
  const cookieAccept = $('cookie-accept');
  let cookieAccepted = false;
  try {
    cookieAccepted = Boolean(localStorage.getItem(COOKIE_KEY));
  } catch {
    cookieAccepted = false;
  }
  if (cookieAccepted) {
    initMetrika();
  } else if (cookieBanner) {
    cookieBanner.hidden = false;
  }
  if (cookieAccept && cookieBanner) {
    cookieAccept.addEventListener('click', () => {
      try {
        localStorage.setItem(COOKIE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
      cookieBanner.hidden = true;
      initMetrika();
    });
  }

  // Default dates (local timezone) & init
  const today = new Date();
  const isoToday = toLocalIsoDate(today);
  const startDate = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 15);
  const start = toLocalIsoDate(startDate);
  $('doc-date').value = isoToday;
  $('claim-start').value = start;
  $('claim-end').value = isoToday;

  // Default tab from URL/body + optional ?sum= query parameter
  const urlParams = new URLSearchParams(window.location.search);
  const sumParam = Number(urlParams.get('sum'));
  if (Number.isFinite(sumParam) && sumParam > 0) {
    $('npd-amount').value = sumParam;
    $('doc-sum').value = sumParam;
    syncPresetChips('[data-preset-npd]', sumParam);
  }

  const defaultTab = document.body.dataset.defaultTab;
  if (defaultTab && ['calc', 'docs', 'claim'].includes(defaultTab)) {
    activateTab(defaultTab);
  }

  loadSavedProfile();
  updateNpdCalc();
  syncPresetChips('[data-preset-doc]', Number($('doc-sum').value) || 0);
  updateDocsPreview();
  updateClaim();
})();
