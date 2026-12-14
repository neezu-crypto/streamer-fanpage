//  fanpage-design-pass.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageDesignPass()으로 필요한 함수·값을 넘겨준다.

let publishFanpageEmoteContext, renderFanPage, showToast, callDesignPass, showFanPageModal, DEFAULT_FANPAGE_LAYOUT, callSave, profileForLinkSave, writePageCache, publicPageCopy, $;
const app = {};
export function bindFanpageDesignPass(deps) {
  ({ publishFanpageEmoteContext, renderFanPage, showToast, callDesignPass, showFanPageModal, DEFAULT_FANPAGE_LAYOUT, callSave, profileForLinkSave, writePageCache, publicPageCopy, $ } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

const DESIGN_PASS_PREVIEW_SECONDS = 60;
const PAID_FANPAGE_LAYOUTS = [3, 4, 5];
function isPaidLayout(layout) { return PAID_FANPAGE_LAYOUTS.includes(Number(layout)); }
const DESIGN_PASS_LABELS = { 3: '디자인 3(손그림 스티커북)', 4: '디자인 4(포토카드 바인더)', 5: '디자인 5(이불 덮어주기)' };
//  숫자 뒤 조사: 받침 있는 숫자(0·1·3·6·7·8)는 앞 형태, 없으면 뒤 형태.
function numberJosa(n, withBatchim, withoutBatchim) {
  return [0, 1, 3, 6, 7, 8].includes(Math.abs(Number(n)) % 10) ? withBatchim : withoutBatchim;
}
function designPassOwned(page, layout = 3) {
  return app.isAdminUser === true || page?.designPass?.[`layout${Number(layout)}`] === true;
}
export function designPassPriceCash(page) {
  return Number(page?.designPass?.priceCash) > 0 ? Number(page.designPass.priceCash) : 30;
}
export function formatPreviewRemaining(totalSeconds) {
  const seconds = Math.max(0, Math.ceil(totalSeconds));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
// 1분 미리보기 타이머. 화면에서만 적용하며 서버에 아무것도 저장하지 않는다.
export function startDesignPreviewTimer({ seconds = DESIGN_PASS_PREVIEW_SECONDS, onTick, onEnd }) {
  const endAt = Date.now() + seconds * 1000;
  let stopped = false;
  const tick = () => {
    if (stopped) return;
    const remaining = (endAt - Date.now()) / 1000;
    if (remaining <= 0) { stop(); onEnd?.(); return; }
    onTick?.(remaining);
  };
  const handle = window.setInterval(tick, 500);
  function stop() { stopped = true; window.clearInterval(handle); }
  onTick?.(seconds);
  return { stop };
}
//  같은 결제 요청 번호를 다시 써도 결과가 바뀌지 않는(또는 환불돼 쓸 수 없는) 오류인지 판정한다.
function shouldDiscardPaymentRequest(error) {
  const code = String(error && error.code || '').replace(/^functions\//, '');
  if (['failed-precondition', 'already-exists', 'invalid-argument', 'permission-denied', 'resource-exhausted', 'not-found'].includes(code)) return true;
  return code === 'aborted' && /자동 환불했어요/.test(String(error && error.message || ''));
}
function newDesignPassRequestId(streamerId, layout = 3) {
  //  같은 구매 시도의 재시도는 같은 번호를 쓰도록 sessionStorage에 보관한다(중복 차감 방지). 디자인마다 따로 둔다.
  const key = Number(layout) === 3 ? `fanpageDesignPassRequest:${streamerId}` : `fanpageDesignPassRequest:${streamerId}:${Number(layout)}`;
  let value = '';
  try { value = sessionStorage.getItem(key) || ''; } catch (_) { value = ''; }
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(value)) {
    const bytes = new Uint8Array(18);
    crypto.getRandomValues(bytes);
    value = `dp_${Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    try { sessionStorage.setItem(key, value); } catch (_) { /* 저장 불가 시 이번 시도에만 사용 */ }
  }
  return { key, value };
}
//  디자인 3 미리보기(이용권 없음). 창을 닫아도 남은 시간 동안 화면에 유지하고, 끝나면 저장된 디자인으로 돌아간다.
// 서버에는 아무것도 저장하지 않는다. 화면 갱신으로 디자인 창이 다시 만들어져도 저장된 디자인을 잃지 않도록 모듈에 보관한다.
export let designPreview = null; // { streamerId, savedLayout, layout, timer }
export function designPreviewSavedLayout(streamerId) {
  return designPreview && designPreview.streamerId === streamerId ? designPreview.savedLayout : null;
}
export function stopDesignPreview() {
  const wasPreviewing = !!designPreview;
  designPreview?.timer.stop();
  designPreview = null;
  document.getElementById('designPreviewBar')?.remove();
  if (wasPreviewing && app.currentPage) publishFanpageEmoteContext(app.currentPage);
}
//  2026-11-20 미리보기 띠: 이용권 없는 유료 디자인을 미리보는 동안 화면 위에 남은 시간과 [이용권 구매]·[그만 보기]를 띄운다.
//  디자인을 고른 본인 화면에만 생긴다(방문자에게는 미리보기 자체가 없음). 서버 호출 없음, 다시 그려도 사라지지 않게 body에 둔다.
function renderDesignPreviewBar(layout) {
  document.getElementById('designPreviewBar')?.remove();
  const bar = document.createElement('div');
  bar.id = 'designPreviewBar';
  bar.className = 'design-preview-bar';
  bar.setAttribute('role', 'status');
  const text = document.createElement('p');
  text.className = 'design-preview-bar-text';
  const buy = document.createElement('button');
  buy.type = 'button'; buy.className = 'button button-primary'; buy.textContent = '이용권 구매';
  const stop = document.createElement('button');
  stop.type = 'button'; stop.className = 'button'; stop.textContent = '그만 보기';
  const actions = document.createElement('div');
  actions.className = 'design-preview-bar-actions';
  actions.append(buy, stop);
  bar.append(text, actions);
  buy.addEventListener('click', () => {
    if (!app.currentPage) return;
    openDesignPassPurchaseDialog(app.currentPage, {
      layout,
      onPurchased: () => document.getElementById('layoutDesignDialog')?._onPassPurchased?.(layout),
    });
  });
  stop.addEventListener('click', () => endDesignPreview('미리보기를 끝내고 저장된 디자인으로 돌아왔어요.'));
  document.body.append(bar);
  return text;
}
function designPreviewStatusText(remaining, layout = designPreview?.layout || 3) {
  return `디자인 ${layout} 미리보기 중이에요 (${formatPreviewRemaining(remaining)} 남음). 구매하면 저장할 수 있어요.`;
}
function endDesignPreview(message) {
  const preview = designPreview;
  if (!preview) return;
  stopDesignPreview();
  const page = app.currentPage;
  if (!page || page.streamer.id !== preview.streamerId) return;
  page.profile = { ...(page.profile || {}), layoutDesign: preview.savedLayout };
  const dialog = document.getElementById('layoutDesignDialog');
  const wasOpen = !!dialog?.open;
  if (dialog) {
    dialog._syncDraft?.(preview.savedLayout, message || '');
    if (dialog.open) dialog.close();
  }
  renderFanPage(page, dialog ? { preservedLayoutDesignDialog: dialog, reopenLayoutDesignDialog: wasOpen } : {});
  if (message) showToast(message);
}
function startDesignPreview(page, savedLayout, layout = 3) {
  stopDesignPreview();
  const streamerId = page.streamer.id;
  const barText = renderDesignPreviewBar(Number(layout));
  designPreview = {
    streamerId,
    savedLayout,
    layout: Number(layout),
    timer: startDesignPreviewTimer({
      onTick: (remaining) => {
        barText.textContent = `디자인 ${layout} 미리보기 중 · ${formatPreviewRemaining(remaining)} 남음`;
        const el = document.querySelector('#layoutDesignDialog .profile-layout-status');
        if (el) el.textContent = designPreviewStatusText(remaining, layout);
      },
      onEnd: () => endDesignPreview('미리보기 시간이 끝나 저장된 디자인으로 돌아왔어요.'),
    }),
  };
  publishFanpageEmoteContext(page);
}

export function openDesignPassPurchaseDialog(page, { onPurchased, layout = 3, gift = false, chooseLayout = false } = {}) {
  layout = isPaidLayout(layout) ? Number(layout) : 3;
  //  chooseLayout: 주간 일정표처럼 디자인과 무관한 곳에서 열 때 살 디자인을 고르게 한다. 아직 없는 유료 디자인만 보여 준다.
  const choosable = chooseLayout ? PAID_FANPAGE_LAYOUTS.filter((n) => !designPassOwned(page, n)) : [];
  if (choosable.length && !choosable.includes(layout)) layout = choosable[0];
  let passKey = `layout${layout}`;
  const streamerId = page.streamer.id;
  const priceCash = designPassPriceCash(page);
  document.getElementById('designPassDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'designPassDialog';
  dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div');
  card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2');
  const lead = document.createElement('p');
  lead.className = 'design-pass-lead';
  lead.textContent = gift
    ? `내 통합 캐시 ${priceCash}캐시로 ${page.streamer.nickname || '스트리머'}님 팬페이지에 이 디자인을 열어 줘요. 한 번 열면 계속 쓸 수 있어요.`
    : `${priceCash}캐시로 한 번 구매하면 계속 쓸 수 있어요.`;
  const list = document.createElement('ul');
  list.className = 'design-pass-benefits';
  const benefits = () => (gift ? [
    `${DESIGN_PASS_LABELS[layout]} 레이아웃`,
    '주간 일정표의 고급 템플릿 9종 전체',
    '디자인을 바꿀지는 스트리머가 정해요',
    '이 팬페이지에 적용되며 누가 선물했는지는 공개되지 않아요',
  ] : [
    `${DESIGN_PASS_LABELS[layout]} 레이아웃`,
    '주간 일정표의 고급 템플릿 9종 전체 (어떤 디자인에서도 사용)',
    '다른 유료 디자인은 따로 구매해요',
    '이 팬페이지에 적용되며 다른 계정·페이지로 옮길 수 없어요',
  ]);
  const syncLayoutTexts = () => {
    title.textContent = chooseLayout ? (gift ? '유료 디자인 선물하기' : '유료 디자인 이용권') : gift ? `디자인 ${layout} 선물하기` : `디자인 ${layout} 이용권`;
    list.replaceChildren(...benefits().map((text) => { const li = document.createElement('li'); li.textContent = text; return li; }));
  };
  syncLayoutTexts();
  //  살 디자인 고르기(chooseLayout일 때만). 어느 유료 디자인이든 하나만 있으면 고급 템플릿이 열린다고 안내한다.
  const picker = document.createElement('fieldset');
  picker.className = 'design-pass-picker';
  picker.hidden = !chooseLayout || choosable.length < 2;
  if (chooseLayout) {
    const legend = document.createElement('legend');
    legend.textContent = '살 디자인 고르기';
    const hint = document.createElement('small');
    hint.textContent = '어느 디자인이든 하나만 있으면 고급 템플릿이 열려요.';
    picker.append(legend, hint);
    choosable.forEach((n) => {
      const label = document.createElement('label');
      const input = document.createElement('input');
      input.type = 'radio'; input.name = 'designPassPickLayout'; input.value = String(n); input.checked = n === layout;
      input.addEventListener('change', () => {
        if (!input.checked || busy) return;
        layout = n; passKey = `layout${layout}`;
        syncLayoutTexts();
        refreshBalance();
      });
      label.append(input, ` ${DESIGN_PASS_LABELS[n]}`);
      picker.append(label);
    });
  }
  const balance = document.createElement('p');
  balance.className = 'design-pass-balance';
  balance.setAttribute('role', 'status');
  balance.textContent = '통합 캐시 잔액을 확인하고 있어요.';
  const notice = document.createElement('p');
  notice.className = 'design-pass-notice';
  notice.textContent = '구매 즉시 적용되며 일반 취소·환불은 되지 않아요. 결제 오류나 이중 차감은 자동으로 환불돼요. 통합 캐시는 100원 = 1캐시예요.';
  const actions = document.createElement('div');
  actions.className = 'design-pass-actions';
  const cancel = document.createElement('button');
  cancel.type = 'button'; cancel.className = 'button'; cancel.textContent = '닫기';
  const pay = document.createElement('button');
  const payLabel = gift ? `${priceCash}캐시로 선물` : `${priceCash}캐시로 구매`;
  pay.type = 'button'; pay.className = 'button button-primary'; pay.textContent = payLabel; pay.disabled = true;
  const charge = document.createElement('a');
  charge.className = 'button design-pass-charge-link';
  charge.href = 'https://neezu-crypto.github.io/streamer-game-series-shop/customer-center.html?open=charge';
  charge.target = '_blank'; charge.rel = 'noopener noreferrer';
  charge.textContent = '통합 캐시 충전하기 ↗'; charge.hidden = true;
  actions.append(cancel, charge, pay);
  card.append(title, lead, picker, list, balance, notice, actions);
  dialog.append(card);
  document.body.append(dialog);
  let busy = false;
  const closeDialog = () => { if (!busy && dialog.open) dialog.close(); };
  cancel.addEventListener('click', closeDialog);
  dialog.addEventListener('cancel', (event) => { event.preventDefault(); closeDialog(); });
  dialog.addEventListener('close', () => dialog.remove());
  // 잔액 조회: 창을 열 때, 충전 탭에서 돌아왔을 때(포커스·화면 복귀), 창이 열려 있는 동안 15초마다 다시 확인한다.
  let checking = false; let firstCheck = true;
  const refreshBalance = () => {
    if (checking || busy || !dialog.isConnected) return;
    checking = true;
    callDesignPass({ action: 'status', streamerId, layout }).then((result) => {
      if (busy || !dialog.isConnected) return;
      const data = result.data || {};
      if (data.owned) { balance.textContent = gift ? '이 팬페이지에는 이미 이 디자인이 열려 있어요.' : '이미 이용권이 있어요.'; pay.disabled = true; charge.hidden = true; onPurchased?.({ alreadyOwned: true }); return; }
      const cash = Number(data.balanceCash) || 0;
      balance.textContent = cash >= priceCash
        ? `현재 통합 캐시 ${cash.toLocaleString('ko-KR')}캐시`
        : `통합 캐시가 부족해요. (보유 ${cash.toLocaleString('ko-KR')}캐시 / 필요 ${priceCash}캐시) 충전하면 이 창에 바로 반영돼요.`;
      pay.disabled = cash < priceCash;
      charge.hidden = cash >= priceCash;
    }).catch((error) => { if (firstCheck) balance.textContent = error.message || '잔액을 확인하지 못했어요.'; })
      .finally(() => { checking = false; firstCheck = false; });
  };
  refreshBalance();
  const onReturn = () => { if (!document.hidden) refreshBalance(); };
  const balanceTimer = window.setInterval(() => { if (!document.hidden) refreshBalance(); }, 15000);
  window.addEventListener('focus', onReturn);
  document.addEventListener('visibilitychange', onReturn);
  dialog.addEventListener('close', () => {
    window.clearInterval(balanceTimer);
    window.removeEventListener('focus', onReturn);
    document.removeEventListener('visibilitychange', onReturn);
  });
  pay.addEventListener('click', async () => {
    if (busy) return;
    busy = true; pay.disabled = true; cancel.disabled = true; pay.textContent = '결제 중…';
    const request = newDesignPassRequestId(streamerId, layout);
    try {
      const result = await callDesignPass({ action: 'purchase', streamerId, layout, requestId: request.value });
      try { sessionStorage.removeItem(request.key); } catch (_) { /* 무시 */ }
      const data = result.data || {};
      if (data.status !== 'activated' && data.status !== 'owned') throw new Error('결제 결과를 확인하지 못했어요. 잠시 후 다시 확인해 주세요.');
      if (!gift) {
        if (app.currentPage?.streamer.id === streamerId) app.currentPage.designPass = { ...(app.currentPage.designPass || {}), [passKey]: true, priceCash };
        page.designPass = { ...(page.designPass || {}), [passKey]: true, priceCash };
      }
      busy = false;
      dialog.close();
      showToast(data.status === 'owned' ? (gift ? '이미 열려 있는 디자인이에요.' : '이미 이용권이 있어요.')
        : gift ? `디자인 ${layout} 이용권을 선물했어요. 스트리머에게 알림이 가요!` : `디자인 ${layout} 이용권을 구매했어요.`);
      onPurchased?.({ alreadyOwned: data.status === 'owned' });
    } catch (error) {
      // 확정 실패(잔액 부족·이미 환불됨 등)면 요청 번호를 버려 다음 시도가 새 번호로 결제되게 한다. 결과 불명(네트워크 등)은 같은 번호를 유지한다.
      if (shouldDiscardPaymentRequest(error)) { try { sessionStorage.removeItem(request.key); } catch (_) { /* 무시 */ } }
      busy = false; cancel.disabled = false; pay.textContent = payLabel;
      pay.disabled = false;
      balance.textContent = error.message || '구매하지 못했어요. 차감된 캐시는 자동으로 확인돼요.';
    }
  });
  showFanPageModal(dialog);
  return dialog;
}

//  스트리머에게 팬 선물 알림(서버가 한 번만 전달하고 지운다). 누가 보냈는지는 없다.
export function showFanGiftNotices(notices) {
  document.getElementById('fanGiftNoticeDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'fanGiftNoticeDialog'; dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2'); title.textContent = '🎁 팬이 선물을 보냈어요!';
  const list = document.createElement('ul'); list.className = 'design-pass-benefits';
  const format = new Intl.DateTimeFormat('ko-KR', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  notices.forEach((notice) => {
    const li = document.createElement('li');
    li.textContent = `${notice.label}${notice.at ? ` · ${format.format(notice.at)}` : ''}`;
    list.append(li);
  });
  const note = document.createElement('p'); note.className = 'design-pass-notice';
  note.textContent = notices.some((n) => n.kind === 'design')
    ? '선물받은 디자인은 🎨 디자인에서 바로 고를 수 있어요. 다마고치는 다마고치 탭에서 만날 수 있어요.'
    : '다마고치 탭에서 새 가족을 만날 수 있어요.';
  const actions = document.createElement('div'); actions.className = 'design-pass-actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button button-primary'; close.textContent = '고마워요!';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  card.append(title, list, note, actions); dialog.append(card); document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  showFanPageModal(dialog);
}

export function openDesignGiftChooser(page) {
  document.getElementById('designGiftDialog')?.remove();
  const dialog = document.createElement('dialog');
  dialog.id = 'designGiftDialog'; dialog.className = 'account-dialog design-pass-dialog';
  const card = document.createElement('div'); card.className = 'account-dialog-card design-pass-dialog-card';
  const title = document.createElement('h2'); title.textContent = '팬페이지에 선물하기';
  const lead = document.createElement('p'); lead.className = 'design-pass-lead';
  lead.textContent = '내 통합 캐시로 유료 디자인을 열어 주거나 다마고치를 분양해 줄 수 있어요. 선물한 사람은 공개되지 않고, 스트리머에게 선물 알림이 가요.';
  const list = document.createElement('div'); list.className = 'design-pass-actions design-gift-choices';
  const groupHeading = (text) => { const h = document.createElement('p'); h.className = 'design-gift-group'; h.textContent = text; return h; };
  list.append(groupHeading('팬페이지 디자인 · 여기서 바로 결제'));
  //  이미 열린 디자인(선물받았거나 직접 산 것)은 선물할 수 없게 막는다. 확인 전에는 눌러도 결제 창에서 다시 확인한다.
  const designChoices = new Map();
  PAID_FANPAGE_LAYOUTS.forEach((layout) => {
    const choice = document.createElement('button'); choice.type = 'button'; choice.className = 'button';
    choice.textContent = `🎁 ${DESIGN_PASS_LABELS[layout]} · ${designPassPriceCash(page)}캐시`;
    choice.title = `${DESIGN_PASS_LABELS[layout]} 이용권을 선물합니다`;
    choice.disabled = true;
    choice.addEventListener('click', () => { dialog.close(); openDesignPassPurchaseDialog(page, { layout, gift: true }); });
    designChoices.set(layout, choice);
    list.append(choice);
  });
  callDesignPass({ action: 'gift-status', streamerId: page.streamer.id }).then((result) => {
    const owned = new Set((result.data?.ownedLayouts || []).map(Number));
    designChoices.forEach((choice, layout) => {
      if (owned.has(layout)) {
        choice.disabled = true;
        choice.textContent = `✓ ${DESIGN_PASS_LABELS[layout]} · 이미 열려 있어요`;
        choice.title = '이 팬페이지에는 이미 열려 있는 디자인이라 선물할 수 없어요';
      } else choice.disabled = false;
    });
  }).catch(() => { designChoices.forEach((choice) => { choice.disabled = false; }); });
  //  다마고치 선물: 통합 상점 분양소를 선물 모드(?gift=)로 연다. 결제는 상점에서 내 통합 캐시로 한다.
  const pet = document.createElement('a'); pet.className = 'button';
  pet.href = `https://neezu-crypto.github.io/streamer-game-series-shop/tamagotchi.html?gift=${encodeURIComponent(page.streamer.id)}`;
  pet.target = '_blank'; pet.rel = 'noopener noreferrer';
  pet.textContent = '🐣 새 다마고치 분양해 주기 ↗'; pet.title = '통합 상점 분양소에서 이 스트리머에게 다마고치를 선물합니다';
  const train = document.createElement('a'); train.className = 'button';
  train.href = `https://neezu-crypto.github.io/streamer-game-series-shop/tamagotchi-world.html?gift=${encodeURIComponent(page.streamer.id)}#train`;
  train.target = '_blank'; train.rel = 'noopener noreferrer';
  train.textContent = '🎓 지금 있는 다마고치에게 재주·이름 선물 ↗'; train.title = '통합 상점 훈련소에서 이 스트리머의 다마고치에게 재주나 이름을 선물합니다';
  list.append(groupHeading('다마고치 · 통합 상점(새 탭)에서 결제'), pet, train);
  const actions = document.createElement('div'); actions.className = 'design-pass-actions';
  const close = document.createElement('button'); close.type = 'button'; close.className = 'button'; close.textContent = '닫기';
  close.addEventListener('click', () => dialog.close());
  actions.append(close);
  card.append(title, lead, list, actions); dialog.append(card); document.body.append(dialog);
  dialog.addEventListener('close', () => dialog.remove());
  showFanPageModal(dialog);
}

export function renderFanPageLayoutDesignDialog(page, activeLayout) {
  const dialog = document.createElement('dialog');
  dialog.id = 'layoutDesignDialog';
  dialog.className = 'account-dialog profile-layout-dialog';

  const card = document.createElement('div');
  card.className = 'account-dialog-card profile-layout-dialog-card';
  const headingRow = document.createElement('div');
  headingRow.className = 'profile-editor-heading';
  const headingCopy = document.createElement('div');
  const eyebrow = document.createElement('p');
  eyebrow.className = 'eyebrow';
  eyebrow.textContent = 'PAGE DESIGN';
  const heading = document.createElement('h2');
  heading.textContent = '페이지 디자인';
  headingCopy.append(eyebrow, heading);
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'button profile-settings-close layout-design-dialog-close';
  close.setAttribute('aria-label', '페이지 디자인 닫기');
  close.textContent = '×';
  headingRow.append(headingCopy, close);

  const intro = document.createElement('p');
  intro.className = 'profile-layout-dialog-intro';
  intro.textContent = '디자인을 고르면 바로 적용되고 저장돼요. 이용권이 없는 유료 디자인은 1분 동안 미리본 뒤 원래 디자인으로 돌아와요.';
  const layoutChoice = document.createElement('fieldset');
  layoutChoice.className = 'profile-layout-choice';
  const layoutLegend = document.createElement('legend');
  layoutLegend.textContent = '페이지 레이아웃';
  const layoutOptions = document.createElement('div');
  layoutOptions.className = 'profile-layout-options';
  const status = document.createElement('p');
  status.className = 'profile-layout-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const displayedLayout = [1, 2, 3, 4, 5].includes(Number(activeLayout)) ? Number(activeLayout) : DEFAULT_FANPAGE_LAYOUT;
  // 미리보기 중에 창이 다시 만들어진 경우에는 화면에 보이는 디자인이 아니라 마지막으로 저장된 디자인이 기준이다.
  const initialLayout = designPreviewSavedLayout(page.streamer.id) ?? displayedLayout;
  let draftLayout = displayedLayout;
  let saving = false;

  const setDisabled = (disabled) => {
    layoutOptions.querySelectorAll('input').forEach((input) => { input.disabled = disabled; });
  };
  //  2026-11-20 고르면 바로 적용하고 창을 닫는다. 무료·이용권 있는 디자인은 저장, 없는 유료 디자인은 1분 미리보기 뒤 되돌린다.
  //  반환값: 'same'(지금 디자인) | 'preview'(이용권 없는 유료) | 'apply'(저장 대상) | ''(처리 안 함)
  const applyLayoutPreview = (selectedLayout) => {
    if (saving) return '';
    const targetPage = app.currentPage;
    if (!targetPage || targetPage.streamer.id !== page.streamer.id) return '';
    const previousLayout = [1, 2, 3, 4, 5].includes(Number(targetPage.profile?.layoutDesign))
      ? Number(targetPage.profile.layoutDesign)
      : DEFAULT_FANPAGE_LAYOUT;
    draftLayout = selectedLayout;
    if (selectedLayout === initialLayout) stopDesignPreview();
    if (selectedLayout === previousLayout) {
      status.textContent = '';
      return 'same';
    }
    const previousProfile = { ...(targetPage.profile || {}) };
    targetPage.profile = { ...previousProfile, layoutDesign: selectedLayout };
    const previewOnly = isPaidLayout(selectedLayout) && !designPassOwned(targetPage, selectedLayout);
    status.textContent = previewOnly
      ? designPreviewStatusText(DESIGN_PASS_PREVIEW_SECONDS, selectedLayout)
      : '선택한 디자인을 저장하고 있어요.';
    syncPassPanel();
    if (previewOnly) startDesignPreview(targetPage, initialLayout, selectedLayout);
    else stopDesignPreview();
    // Re-rendering removes the dialog from the document. Close it first so the
    //  preserved instance can be attached and opened again without an
    // InvalidStateError from showModal() on an already-open, detached dialog.
    if (dialog.open) dialog.close();
    renderFanPage(targetPage, {
      preservedLayoutDesignDialog: dialog,
      reopenLayoutDesignDialog: false,
    });
    return previewOnly ? 'preview' : 'apply';
  };
  //  미리보기가 끝났을 때 이 창의 선택 상태를 저장된 디자인으로 맞춘다(모듈의 endDesignPreview가 호출).
  dialog._syncDraft = (layout, message) => {
    draftLayout = layout;
    layoutOptions.querySelectorAll('input').forEach((input) => { input.checked = Number(input.value) === layout; });
    status.textContent = message || '';
  };
  const saveLayoutAndClose = async () => {
    if (saving) return;
    const targetPage = app.currentPage;
    if (!targetPage || targetPage.streamer.id !== page.streamer.id) return;
    const requestedLayout = Number(draftLayout);
    if (![1, 2, 3, 4, 5].includes(requestedLayout)) {
      showToast('페이지 디자인 선택을 확인해 주세요.');
      return;
    }
    if (requestedLayout === initialLayout) {
      stopDesignPreview();
      dialog.close();
      return;
    }
    if (isPaidLayout(requestedLayout) && !designPassOwned(targetPage, requestedLayout)) {
      // 이용권이 없는 유료 디자인(3·4)은 저장하지 않는다. 창만 닫고, 남은 미리보기 시간 동안은 화면에 유지한다.
      // 시간이 끝나면 endDesignPreview가 저장된 디자인으로 되돌린다.
      if (!designPreview) startDesignPreview(targetPage, initialLayout, requestedLayout);
      dialog.close();
      showToast('미리보기는 남은 시간 동안만 유지돼요. 저장하려면 이용권을 구매해 주세요.');
      return;
    }
    stopDesignPreview();
    saving = true;
    setDisabled(true);
    close.disabled = true;
    status.textContent = '선택한 디자인을 저장하고 있어요.';
    //  고르자마자 바로 알린다. 서버가 잠들어 있으면 저장까지 몇 초 걸려도, 완료·실패 알림이 올 때까지 남는다.
    const savingMessage = `디자인 ${requestedLayout}${requestedLayout === 3 ? '으로' : '로'} 바꿨어요. 저장하는 중…`;
    showToast(savingMessage, { sticky: true });
    const previousProfile = { ...(targetPage.profile || {}), layoutDesign: initialLayout };
    try {
      const result = await callSave({
        streamerId: targetPage.streamer.id,
        profile: profileForLinkSave(previousProfile, 'layoutDesign', requestedLayout),
      });
      if (app.currentPage?.streamer.id !== targetPage.streamer.id) return;
      const savedLayout = Number(result?.data?.page?.profile?.layoutDesign);
      if (savedLayout !== requestedLayout) {
        throw new Error('저장 결과에서 선택한 디자인을 확인하지 못했어요. 다시 시도해 주세요.');
      }
      // Keep the locally rendered page in sync with the server-normalized
      // response. This prevents a refresh/render race from putting the old
      // layout back on screen after a successful save.
      app.currentPage.profile = { ...(result.data.page.profile || {}), layoutDesign: requestedLayout };
      // 이 브라우저의 저장 사본도 바로 바꿔, 새로고침할 때 예전 디자인이 먼저 보이지 않게 한다.
      writePageCache(app.currentPage.streamer.id, publicPageCopy(app.currentPage));
      dialog.close();
      // Previewing keeps this dialog instance alive across full page renders
      // so its unsaved selection is not lost. Once the server accepts that
      // selection, however, the old closure still has the former
      //  `initialLayout` and may also retain its temporary disabled controls.
      //  Replace it with a new instance based on the saved profile before the
      // user opens the design dialog again.
      renderFanPage(app.currentPage);
      showToast('페이지 디자인을 저장했어요.');
    } catch (error) {
      if (app.currentPage?.streamer.id !== targetPage.streamer.id) return;
      app.currentPage.profile = { ...(app.currentPage.profile || {}), layoutDesign: initialLayout };
      renderFanPage(app.currentPage);
      showToast(error.message || '페이지 디자인을 저장하지 못했어요.');
    } finally {
      saving = false;
      if (close.isConnected) close.disabled = false;
      //  다른 페이지로 옮겨 가 완료 알림이 생략된 경우에도 '저장하는 중' 안내가 남지 않게 한다.
      if ($('toast').textContent === savingMessage) $('toast').classList.remove('is-visible');
    }
  };
  close.addEventListener('click', () => void saveLayoutAndClose());
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    void saveLayoutAndClose();
  });

  const layoutOptionsData = [
    [1, '디자인 1 · 파스텔 만화풍', '포근한 파스텔 컬러와 캐릭터가 있는 디자인'],
    [2, '디자인 2 · 기존 팬페이지', '차분한 어두운 톤의 기존 팬페이지 디자인'],
    [3, '디자인 3 · 손그림 스티커북', '단색 종이 바탕과 굵은 손그림 테두리'],
    [4, '디자인 4 · 포토카드 바인더', '포토카드 바인더처럼 탭이 한 장씩 넘어가는 파스텔 디자인'],
    [5, '디자인 5 · 이불 덮어주기', '잠든 사람에게 탭마다 이불을 한 장씩 덮어 주는 침실 디자인'],
  ];
  layoutOptionsData.forEach(([value, titleText, descriptionText]) => {
    const option = document.createElement('label');
    option.className = 'profile-layout-option';
    const radio = document.createElement('input');
    radio.type = 'radio';
    radio.name = 'layoutDesignChoice';
    radio.value = String(value);
    radio.checked = activeLayout === value;
    radio.setAttribute('aria-label', titleText);
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      const value = Number(radio.value);
      const result = applyLayoutPreview(value);
      if (result === 'preview') {
        showToast(`디자인 ${value}을 1분 동안 미리봐요. 저장하려면 디자인 창에서 이용권을 구매해 주세요.`);
      } else if (result === 'apply' || result === 'same') {
        void saveLayoutAndClose();
      }
    });
    const copy = document.createElement('span');
    copy.className = 'profile-layout-option-copy';
    const optionTitle = document.createElement('strong');
    optionTitle.textContent = titleText;
    const optionDescription = document.createElement('small');
    optionDescription.textContent = descriptionText;
    if (isPaidLayout(value) && !designPassOwned(page, value)) {
      optionDescription.textContent = `디자인 ${value} 구매자 전용 · 1분 미리보기 가능 · ${designPassPriceCash(page)}캐시 영구 이용`;
    }
    copy.append(optionTitle, optionDescription);
    const thumb = document.createElement('span');
    thumb.className = `profile-layout-thumb profile-layout-thumb-${value}`;
    thumb.setAttribute('aria-hidden', 'true');
    thumb.innerHTML = '<i></i><i></i><i></i>';
    option.append(radio, thumb, copy);
    layoutOptions.append(option);
  });
  const passPanel = document.createElement('div');
  passPanel.className = 'design-pass-panel';
  const passText = document.createElement('p');
  passText.className = 'design-pass-panel-text';
  const buy = document.createElement('button');
  buy.type = 'button'; buy.className = 'button button-primary design-pass-buy';
  passPanel.append(passText, buy);
  const adminPassRow = document.createElement('div');
  adminPassRow.className = 'design-pass-admin-row';
  const adminPassButton = document.createElement('button');
  adminPassButton.type = 'button'; adminPassButton.className = 'button design-pass-admin-button';
  adminPassRow.append(adminPassButton);
  // 안내할 유료 디자인: 지금 고른 디자인이 유료면 그 디자인, 아니면 아직 없는 첫 유료 디자인.
  const passPanelLayout = () => {
    const target = app.currentPage || page;
    if (isPaidLayout(draftLayout)) return Number(draftLayout);
    return PAID_FANPAGE_LAYOUTS.find((n) => !designPassOwned(target, n)) || 3;
  };
  function syncPassPanel() {
    const target = app.currentPage || page;
    const layout = passPanelLayout();
    const owned = designPassOwned(target, layout);
    const adminOwned = target.designPass?.[`layout${layout}`] === true;
    //  무료 디자인을 고른 동안에는 구매 안내를 숨긴다(유료 디자인을 골랐을 때만 그 디자인의 구매 버튼).
    passPanel.hidden = owned || !isPaidLayout(draftLayout);
    passText.textContent = `디자인 ${layout}${numberJosa(layout, '은', '는')} 이용권 구매자 전용이에요(디자인마다 따로 구매). 이용권이 있으면 주간 일정표의 고급 템플릿도 쓸 수 있어요. 지금은 1분 동안 미리볼 수 있어요.`;
    buy.textContent = `디자인 ${layout} 이용권 구매 · ${designPassPriceCash(page)}캐시 (영구)`;
    adminPassRow.hidden = app.isAdminUser !== true;
    adminPassButton.textContent = adminOwned ? `관리자: 디자인 ${layout} 이용권 회수` : `관리자: 디자인 ${layout} 이용권 부여`;
  }
  const handlePassPurchased = (layout) => {
        stopDesignPreview();
        syncPassPanel();
        status.textContent = Number(draftLayout) === layout
          ? `이용권을 구매했어요. 디자인 ${layout}${numberJosa(layout, '을', '를')} 저장할게요.`
          : `이용권을 구매했어요. 이제 디자인 ${layout}${numberJosa(layout, '을', '를')} 고르면 바로 저장돼요.`;
        layoutOptions.querySelectorAll('.profile-layout-option-copy small').forEach((small, index) => {
          if (layoutOptionsData[index]?.[0] === layout) small.textContent = layoutOptionsData[index][2];
        });
        //  미리보던 디자인을 샀으면 바로 저장하고 창을 닫는다(고르면 바로 저장되는 방식과 같게).
        if (Number(draftLayout) === layout) void saveLayoutAndClose();
  };
  //  미리보기 띠의 [이용권 구매]도 같은 처리(구매 후 바로 저장)를 쓴다.
  dialog._onPassPurchased = handlePassPurchased;
  buy.addEventListener('click', () => {
    const layout = passPanelLayout();
    openDesignPassPurchaseDialog(app.currentPage || page, { layout, onPurchased: () => handlePassPurchased(layout) });
  });
  adminPassButton.addEventListener('click', async () => {
    const target = app.currentPage || page;
    const layout = passPanelLayout();
    const passKey = `layout${layout}`;
    const grant = target.designPass?.[passKey] !== true;
    adminPassButton.disabled = true;
    try {
      const result = await callDesignPass({ action: grant ? 'admin-grant' : 'admin-revoke', streamerId: target.streamer.id, layout });
      target.designPass = { ...(target.designPass || {}), [passKey]: result.data?.owned === true, priceCash: designPassPriceCash(target) };
      showToast(grant ? '이 팬페이지에 이용권을 부여했어요.' : '이 팬페이지의 이용권을 회수했어요.');
    } catch (error) {
      showToast(error.message || '이용권 상태를 바꾸지 못했어요.');
    } finally {
      adminPassButton.disabled = false;
      syncPassPanel();
    }
  });
  syncPassPanel();
  const unownedPaid = PAID_FANPAGE_LAYOUTS.filter((n) => !designPassOwned(page, n) && n !== initialLayout);
  if (unownedPaid.length) {
    status.textContent = `디자인 ${unownedPaid.join('·')}${numberJosa(unownedPaid[unownedPaid.length - 1], '은', '는')} 구매자 전용이에요. 선택하면 1분 동안 미리볼 수 있어요.`;
  }
  layoutChoice.append(layoutLegend, layoutOptions);
  card.append(headingRow, intro, layoutChoice, passPanel, adminPassRow, status);
  dialog.append(card);
  return dialog;
}

