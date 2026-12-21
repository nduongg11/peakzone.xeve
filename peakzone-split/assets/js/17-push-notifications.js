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

  async function pzEnablePush(){
    if(!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)){
      alert('Thiết bị hoặc trình duyệt này chưa hỗ trợ thông báo đẩy. Hãy thử Chrome/Edge hoặc Safari mới.'); return;
    }
    if(!window.isSecureContext){alert('Thông báo đẩy cần website chạy bằng HTTPS.');return;}
    if(typeof sbClient==='undefined' || !sbClient){alert('App chưa kết nối Supabase.');return;}
    try{
      const permission = await Notification.requestPermission();
      if(permission !== 'granted'){alert('Bạn chưa cấp quyền thông báo cho PeakZone. Hãy bật quyền trong cài đặt trình duyệt.');return;}
      const registration = await navigator.serviceWorker.register('/service-worker.js', {scope:'/'});
      await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if(!subscription){
        subscription = await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:b64ToBytes(PZ_VAPID_PUBLIC_KEY)});
      }
      const json = subscription.toJSON();
      const response = await sbClient.from('pz_push_subscriptions').insert({
        court_code:pzCourtCode(), endpoint:json.endpoint,
        p256dh:json.keys && json.keys.p256dh, auth:json.keys && json.keys.auth,
        player_phone:pzPhone(), updated_at:new Date().toISOString()
      }, {onConflict:'endpoint'});
      if(response.error) throw response.error;
      const status=$pz('pzPushGuestStatus'); if(status) status.textContent='✅ Điện thoại này đã đăng ký nhận thông báo từ sân.';
      alert('Đã bật nhận thông báo từ Pickleball Vân Trì!');
    }catch(error){console.error('[PeakZone Push subscribe]',error);alert('Chưa đăng ký được thông báo: '+(error.message||error));}
  }
  window.pzEnablePush = pzEnablePush;
  window.registerPushNotifications = pzEnablePush;

  function pzInjectGuestPush(){
    if(!pzIsGuest()) return;
    const home=$pz('guestHomeCard'); if(!home || $pz('pzGuestPushCard')) return;
    const card=document.createElement('section'); card.id='pzGuestPushCard';
    card.className='rounded-2xl border border-cyan-400/30 bg-slate-900/90 p-4 space-y-2';
    card.innerHTML='<div class="font-extrabold text-white">🔔 Nhận thông báo từ sân</div><p class="text-xs text-slate-300">Bật một lần để nhận tin mời chơi, lịch hoạt động và thông báo từ chủ sân trên điện thoại.</p><button type="button" onclick="pzEnablePush()" class="pz-btn-lime px-4 py-2 rounded-xl text-sm font-bold">BẬT THÔNG BÁO</button><p id="pzPushGuestStatus" class="text-xs text-slate-400">Bạn cần cho phép thông báo khi trình duyệt hỏi.</p><p class="text-[11px] text-slate-400">iPhone/iPad: cần thêm website ra Màn hình chính và mở app từ biểu tượng đó trước khi bật.</p>';
    home.insertBefore(card,home.firstChild);
  }

  async function pzSendBroadcast(){
    if(!pzIsAdmin()){alert('Chỉ tài khoản chủ sân mới được gửi thông báo.');return;}
    const title=($pz('pzPushTitle')?.value||'').trim();
    const body=($pz('pzPushBody')?.value||'').trim();
    const token=($pz('pzPushAdminToken')?.value||'').trim();
    if(!title || !body){alert('Vui lòng nhập tiêu đề và nội dung thông báo.');return;}
    if(!token){alert('Nhập mã bảo mật gửi thông báo đã cấu hình trên Supabase.');return;}
    if(!confirm('Gửi thông báo này đến toàn bộ khách đã bật nhận thông báo của sân?'))return;
    const btn=$pz('pzPushSendBtn'); if(btn){btn.disabled=true;btn.textContent='ĐANG GỬI...';}
    try{
      const response=await fetch(SUPABASE_URL+'/functions/v1/'+PZ_PUSH_FUNCTION,{
        method:'POST',headers:{'Content-Type':'application/json','apikey':SUPABASE_KEY,'Authorization':'Bearer '+SUPABASE_KEY,'x-pz-admin-token':token},
        body:JSON.stringify({court_code:pzCourtCode(),title,body,url:'/'}),
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok) throw new Error(result.error||result.message||('HTTP '+response.status));
      const count=Number(result.sent||0), failed=Number(result.failed||0), total=Number(result.total||0);
      alert(`Đã xử lý gửi thông báo. Thành công: ${count}/${total}. Lỗi: ${failed}.`);
      if($pz('pzPushBody'))$pz('pzPushBody').value='';
    }catch(error){console.error('[PeakZone Push send]',error);alert('Gửi chưa thành công: '+(error.message||error)+'\nKiểm tra cấu hình Supabase theo file HUONG_DAN_PUSH.md.');}
    finally{if(btn){btn.disabled=false;btn.textContent='📢 GỬI THÔNG BÁO TOÀN SÂN';}}
  }
  window.pzSendBroadcast=pzSendBroadcast;

  function pzInjectAdminPanel(){
    if(!pzIsAdmin())return;
    const tab=$pz('tab-settings'); if(!tab || $pz('pzPushAdminPanel'))return;
    const panel=document.createElement('section'); panel.id='pzPushAdminPanel';
    panel.className='pz-card p-4 sm:p-5 space-y-3 max-w-3xl';
    panel.innerHTML=`<div><h3 class="font-display font-bold text-white">📢 Gửi thông báo đến điện thoại khách</h3><p class="text-xs text-slate-400 mt-1">Gửi đến khách đã bấm “Bật thông báo” trong tài khoản khách của sân này.</p></div>
      <label class="block text-xs text-slate-300">Tiêu đề<input id="pzPushTitle" maxlength="60" class="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white" value="📣 Pickleball Vân Trì" placeholder="Tiêu đề thông báo"></label>
      <label class="block text-xs text-slate-300">Nội dung<textarea id="pzPushBody" maxlength="240" rows="3" class="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white" >Đến Vân Trì chơi pick thôi anh chị em ơi! 🏓🔥</textarea></label>
      <label class="block text-xs text-slate-300">Mã bảo mật gửi thông báo (Push Admin Token)<input id="pzPushAdminToken" type="password" autocomplete="off" class="mt-1 w-full rounded-lg bg-slate-950 border border-slate-700 p-2 text-sm text-white" placeholder="Nhập mã đã cài trong Supabase"></label>
      <button id="pzPushSendBtn" type="button" onclick="pzSendBroadcast()" class="pz-btn-lime px-4 py-2 rounded-lg text-xs font-bold">📢 GỬI THÔNG BÁO TOÀN SÂN</button>
      <p class="text-[11px] text-slate-400">Chỉ khách đã cấp quyền và đăng ký nhận thông báo mới nhận được. Không gửi SMS.</p>`;
    tab.insertBefore(panel,tab.firstChild);
  }

  function pzRefresh(){try{pzInjectGuestPush();pzInjectAdminPanel();}catch(e){console.warn('[PeakZone Push UI]',e);}}
  document.addEventListener('DOMContentLoaded',()=>{pzRefresh();setTimeout(pzRefresh,700);setTimeout(pzRefresh,1800);});
  const observer=new MutationObserver(()=>pzRefresh());
  observer.observe(document.documentElement,{childList:true,subtree:true});
  pzAfter('switchTab',function(tab){setTimeout(pzRefresh,100);});
  pzAfter('renderAll',function(){setTimeout(pzRefresh,100);});
})();
