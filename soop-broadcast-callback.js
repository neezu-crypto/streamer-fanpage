// SOOP 동의 화면에서 돌아오는 페이지. 1회용 code를 주소창에서 바로 지우고, 연결을 시작한 팬페이지 탭에만 넘긴다(저장·로그 없음).
(() => {
  const params = new URLSearchParams(location.search);
  const result = { code: params.get('code') || '', state: params.get('state') || '', error: params.get('error') ? 'cancelled' : '' };
  history.replaceState(null, '', location.pathname);
  const message = document.getElementById('message');
  if (!result.code && !result.error) { message.textContent = '연결 정보가 없어요. 팬페이지에서 다시 시작해 주세요.'; return; }
  //  같은 탭으로 온 경우: 시작할 때 남긴 기록이 이 탭에 있다.
  let pending = null;
  try { pending = JSON.parse(sessionStorage.getItem('fanpage.broadcastPending') || 'null'); } catch (_) { pending = null; }
  if (pending && /^[a-z0-9_-]{1,64}$/.test(String(pending.sid))) {
    sessionStorage.setItem('fanpage.broadcastReturn', JSON.stringify(result));
    location.replace(`./#/p/${encodeURIComponent(pending.sid)}`);
    return;
  }
  if (typeof BroadcastChannel !== 'function') { message.textContent = '이 브라우저에서는 연결을 마칠 수 없어요.'; return; }
  const channel = new BroadcastChannel('fanpage-broadcast');
  channel.addEventListener('message', (event) => {
    if (!event.data || event.data.received !== (result.state || 'error')) return;
    message.textContent = '이 창을 닫고 팬페이지에서 결과를 확인해 주세요.';
    setTimeout(() => window.close(), 300);
  });
  channel.postMessage(result);
  setTimeout(() => { if (message.textContent.includes('돌아가고')) message.textContent = '연결을 시작한 팬페이지 창을 찾지 못했어요. 팬페이지에서 다시 연결해 주세요.'; }, 5000);
})();
