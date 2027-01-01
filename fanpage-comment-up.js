//  fanpage-comment-up.js — app.js에서 나눈 부분(2026-12-14). app.js가 bindFanpageCommentUp()으로 필요한 함수·값을 넘겨준다.

let fanPageMemoryStates, callCommentUp, uiCan, requireFanLoginUi;
const app = {};
export function bindFanpageCommentUp(deps) {
  ({ fanPageMemoryStates, callCommentUp, uiCan, requireFanLoginUi } = deps);
  Object.defineProperties(app, Object.getOwnPropertyDescriptors(deps.live || {}));
}

export function fanPageMemoryStateFor(streamerId) {
  let state = fanPageMemoryStates.get(streamerId);
  if (!state) {
    state = { saving: false, deletingId: '', memories: [], loaded: false, loading: false, error: '', revision: 0 };
    fanPageMemoryStates.set(streamerId, state);
  }
  return state;
}

export function renderCommentUpSection(page) {
  const section = document.createElement('section'); section.id = 'commentUpSection'; section.className = 'content-card comment-up-section';
  //  2027-01-02: SOOP 댓글 수집을 멈춰 등록해 둔 게시글 링크와 삭제만 남긴다.
  const note = document.createElement('p'); note.textContent = 'SOOP 약관 개정으로 UP 수와 순위 확인은 승인 후 오픈 예정이에요. 등록된 게시글은 링크를 눌러 SOOP에서 확인해 주세요.';
  const status = document.createElement('p'); status.setAttribute('role', 'status');
  const list = document.createElement('div'); list.className = 'comment-up-list';
  section.append(note, status, list);
  let loaded = false; let loading = false;
  async function load() {
    if (loading) return; loading = true; status.textContent = '게시글을 불러오고 있어요.';
    try {
      const result = (await callCommentUp({ action: 'list', streamerId: page.streamer.id })).data;
      list.replaceChildren();
      const entries = Array.isArray(result.entries) ? result.entries : [];
      status.textContent = entries.length ? '' : '등록된 게시글이 없어요.';
      for (const entry of entries) {
        const card = document.createElement('article'); card.className = 'comment-up-card';
        const head = document.createElement('div'); head.className = 'comment-up-card-head';
        const stationId = (() => { try { return new URL(entry.url).pathname.split('/')[2] || ''; } catch (_) { return ''; } })();
        const link = document.createElement('a'); link.className = 'comment-up-title'; link.href = entry.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
        link.title = 'SOOP 원본 게시글을 새 창으로 열어요';
        link.textContent = `${entry.customTitle || `${entry.visibility === 'fan' ? '애청자 게시글' : '게시글'}${stationId ? ` · ${stationId}` : ''}`} ↗`;
        head.append(link);
        if (uiCan(result.canManage)) {
          const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'button'; remove.textContent = '삭제'; remove.title = '이 게시글을 목록에서 삭제';
          remove.addEventListener('click', async () => {
            if (!window.confirm('이 게시글을 목록에서 삭제할까요?')) return;
            remove.disabled = true;
            try { await callCommentUp({ action: 'delete', streamerId: page.streamer.id, id: entry.id }); loaded = false; await load(); }
            catch (error) { status.textContent = error.message || '삭제하지 못했어요.'; remove.disabled = false; }
          });
          head.append(remove);
        }
        card.append(head); list.append(card);
      }
      loaded = true;
    } catch (error) { status.textContent = error.message || '게시글을 불러오지 못했어요.'; }
    finally { loading = false; }
  }
  section._load = () => { if (!loaded) void load(); };
  return section;
}
