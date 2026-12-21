
(function(){
  'use strict';

  const PZ_VAPID_PUBLIC_KEY = 'BEmySZXMjBtFym_HAG_Lha2onSExF_OjIpQEPvoWyPfFC-EfhDHZVkOJPO6j5wIMu-E8KVCMIZYUFfr3oOXSobg';
  const PZ_PUSH_FUNCTION = 'pz-send-push';
  const $pz = id => document.getElementById(id);

  const b64ToBytes = value => {
    const pad = '='.repeat((4 - value.length % 4) % 4);
    const raw = atob((value + pad).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, c => c.charCodeAt(0));
  };

  const pzIsGuest = () => typeof session !== 'undefined' && session && session.role === 'guest';
  const pzIsAdmin = () => typeof session !== 'undefined' && session && session.role === 'admin';
  const pzCourtCode = () => typeof courtKey === 'function' ? courtKey() : 'PZ-HN01';
  const pzPhone = () => typeof session !== 'undefined' && session ? String(session.phone || '') : '';

  // Tạo phiên gửi thông báo sau khi chủ sân đăng nhập bằng email và PIN.
  async function pzCreatePushSession(email, pin){
    const response = await fetch(SUPABASE_URL + '/functions/v1/' + PZ_PUSH_FUNCTION, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'apikey': SUPABASE_KEY,
        'Authorization': 'Bearer ' + SUPABASE_KEY
      },
      body: JSON.stringify({
        action: 'issue_session',
        email: email,
        pin: pin,
        court_code: pzCourtCode()
      })
    });

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(result.error || result.message || ('HTTP ' + response.status));
    }

    const token = result.token || result.session_token || result.sessionToken;

    if (!token) {
      throw new Error('Máy chủ không trả về phiên gửi thông báo.');
    }

    sessionStorage.setItem('pz_push_owner_session', token);
    return true;
  }

  window.pzCreatePushSession = pzCreatePushSession;

  // Khách đăng ký nhận thông báo.
  async function pzEnablePush(){
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
      alert('Trình duyệt chưa hỗ trợ thông báo đẩy. Hãy thử Chrome hoặc Edge.');
      return;
    }

    if (!window.isSecureContext) {
      alert('Thông báo đẩy cần website chạy bằng HTTPS.');
      return;
    }

    if (typeof sbClient === 'undefined' || !sbClient) {
      alert('App chưa kết nối Supabase.');
      return;
    }

    try {
      const permission = await Notification.requestPermission();

      if (permission !== 'granted') {
        alert('Bạn chưa cấp quyền thông báo cho PeakZone.');
        return;
      }

      const registration = await navigator.serviceWorker.register('/service-worker.js', { scope: '/' });
      await navigator.serviceWorker.ready;

      let subscription = await registration.pushManager.getSubscription();

      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: b64ToBytes(PZ_VAPID_PUBLIC_KEY)
        });
      }

      const json = subscription.toJSON();

      const response = await sbClient.from('pz_push_subscriptions').upsert({
        court_code: pzCourtCode(),
        endpoint: json.endpoint,
        p256dh: json.keys && json.keys.p256dh,
        auth: json.keys && json.keys.auth,
        player_phone: pzPhone(),
        updated_at: new Date().toISOString()
      }, { onConflict: 'endpoint' });

      if (response.error) throw response.error;

      const status = $pz('pzPushGuestStatus');
      if (status) status.textContent = '✅ Điện thoại này đã đăng ký nhận thông báo từ sân.';

      alert('Đã bật nhận thông báo thành công!');
    } catch (error) {
      console.error('[PeakZone Push subscribe]', error);
      alert('Chưa đăng ký được thông báo: ' + (error.message || error));
    }
  }

  window.pzEnablePush = pzEnablePush;

  function pzInjectGuestPush(){
    if (!pzIsGuest()) return;

    const home = $pz('guestHomeCard');
    if (!home || $pz('pzGuestPushCard')) return;

    const card = document.createElement('section');
    card.id = 'pzGuestPushCard';
    card.className = 'rounded-2xl border border-cyan-400/30 bg-slate-900/90 p-4 space-y-2';

    card.innerHTML = '<div class="font-extrabold text-white">🔔 Nhận thông báo từ sân</div>' +
      '<p class="text-xs text-slate-300">Bật một lần để nhận tin mời chơi, lịch hoạt động và thông báo từ chủ sân.</p>' +
      '<button type="button" onclick="pzEnablePush()" class="pz-btn-lime px-4 py-2 rounded-xl text-sm font-bold">BẬT THÔNG BÁO</button>' +
      '<p id="pzPushGuestStatus" class="text-xs text-slate-400">Bạn cần cho phép thông báo khi trình duyệt hỏi.</p>' +
      '<p class="text-[11px] text-slate-400">iPhone/iPad: cần thêm website ra Màn hình chính và mở app từ biểu tượng đó trước khi bật.</p>';

    home.insertBefore(card, home.firstChild);
  }

  // Gửi thông báo ngay, không hỏi mã riêng và không hiện xác nhận.
  async function pzSendBroadcast(){
    if (!pzIsAdmin()) {
      alert('Chỉ tài khoản chủ sân mới được gửi thông báo.');
      return;
    }

    const title = ($pz('pzPushTitle')?.value || '').trim();
    const body = ($pz('pzPushBody')?.value || '').trim();

    if (!title || !body) {
      alert('Vui lòng nhập tiêu đề và nội dung thông báo.');
      return;
    }

    const token = sessionStorage.getItem('pz_push_owner_session');

    if (!token) {
      alert('Phiên gửi thông báo chưa được tạo. Vui lòng đăng xuất rồi đăng nhập lại bằng email và PIN chủ sân.');
      return;
    }

    const btn = $pz('pzPushSendBtn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'ĐANG GỬI...';
    }

    try {
      const response = await fetch(SUPABASE_URL + '/functions/v1/' + PZ_PUSH_FUNCTION, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': SUPABASE_KEY,
          'Authorization': 'Bearer ' + token
        },
        body: JSON.stringify({
          court_code: pzCourtCode(),
          title: title,
          body: body,
          url: '/'
        })
      });

      const result = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(result.error || result.message || ('HTTP ' + response.status));
      }

      const count = Number(result.sent || 0);
      const failed = Number(result.failed || 0);
      const total = Number(result.total || 0);

      alert('Đã xử lý gửi thông báo. Thành công: ' + count + '/' + total + '. Lỗi: ' + failed + '.');

      if ($pz('pzPushBody')) $pz('pzPushBody').value = '';

    } catch (error) {
      console.error('[PeakZone Push send]', error);
      alert('Gửi chưa thành công: ' + (error.message || error));
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = '📢 GỬI THÔNG BÁO TOÀN SÂN';
      }
    }
  }

  window.pzSendBroadcast = pzSendBroadcast;

  // Giao diện chủ sân: không còn ô mã bảo mật.
  function pzInjectAdminPanel(){
    if (!pzIsAdmin()) return;

    const tab = $pz('tab-settings');
    if (!tab || $pz('pzPushAdminPanel')) return;

    const panel = document.createElement('section');
    panel.id = 'pzPushAdminPanel';
    panel.className = 'pz-card p-4 sm:p-5 space-y-3 max-w-3xl';

    panel.innerHTML = `
      <div>
        <h3 class="font-display font-bold text-white">📢 Gửi thông báo đến điện thoại khách</h3>
        <p class="text-xs text-slate-400 mt-1">Gửi đến khách đã bật nhận thông báo của sân này.</p>
      </div>

      <label class="block text-xs text-slate-300">
        Tiêu đề
        <input id="pzPushTitle" maxlength="60"
          class="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white"
          value="📣 Pickleball Vân Trì" placeholder="Tiêu đề thông báo">
      </label>

      <label class="block text-xs text-slate-300">
        Nội dung
        <textarea id="pzPushBody" maxlength="240" rows="3"
          class="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white">Đến Vân Trì chơi pick thôi anh chị em ơi! 🏓🔥</textarea>
      </label>

      <button id="pzPushSendBtn" type="button" onclick="pzSendBroadcast()"
        class="pz-btn-lime px-4 py-2 rounded-lg text-xs font-bold">
        📢 GỬI THÔNG BÁO TOÀN SÂN
      </button>

      <p class="text-[11px] text-slate-400">
        Chỉ khách đã cấp quyền và đăng ký nhận thông báo mới nhận được. Không gửi SMS.
      </p>
    `;

    tab.insertBefore(panel, tab.firstChild);
  }

  function pzRefresh(){
    try {
      pzInjectGuestPush();
      pzInjectAdminPanel();
    } catch (error) {
      console.warn('[PeakZone Push UI]', error);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    pzRefresh();
    setTimeout(pzRefresh, 700);
    setTimeout(pzRefresh, 1800);
  });

  const observer = new MutationObserver(() => pzRefresh());
  observer.observe(document.documentElement, { childList: true, subtree: true });

  pzAfter('switchTab', function(){
    setTimeout(pzRefresh, 100);
  });

  pzAfter('renderAll', function(){
    setTimeout(pzRefresh, 100);
  });

})();
