import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-pz-admin-token',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const adminToken = Deno.env.get('PUSH_ADMIN_TOKEN');
    const vapidPrivateKey = Deno.env.get('VAPID_PRIVATE_KEY');
    const vapidPublicKey = Deno.env.get('VAPID_PUBLIC_KEY');
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!adminToken || !vapidPrivateKey || !vapidPublicKey || !supabaseUrl || !serviceRoleKey) {
      return json({ error: 'Thiếu Edge Function secrets: PUSH_ADMIN_TOKEN, VAPID_PRIVATE_KEY, VAPID_PUBLIC_KEY hoặc cấu hình Supabase.' }, 500);
    }
    if (req.headers.get('x-pz-admin-token') !== adminToken) return json({ error: 'Mã bảo mật chủ sân không đúng.' }, 401);

    const input = await req.json();
    const courtCode = String(input.court_code || '').trim();
    const title = String(input.title || '').trim().slice(0, 60);
    const body = String(input.body || '').trim().slice(0, 240);
    const url = String(input.url || '/');
    if (!courtCode || !title || !body) return json({ error: 'Thiếu court_code, title hoặc body.' }, 400);
    if (!url.startsWith('/') || url.startsWith('//')) return json({ error: 'URL thông báo không hợp lệ.' }, 400);

    const db = createClient(supabaseUrl, serviceRoleKey, { auth: { persistSession: false } });
    const { data: subscriptions, error } = await db
      .from('pz_push_subscriptions')
      .select('id, endpoint, p256dh, auth')
      .eq('court_code', courtCode);
    if (error) return json({ error: `Không đọc được danh sách thiết bị: ${error.message}` }, 500);

    webpush.setVapidDetails('https://peakzone-xeve.netlify.app', vapidPublicKey, vapidPrivateKey);
    let sent = 0;
    let failed = 0;
    let removed = 0;
    const results = await Promise.all((subscriptions || []).map(async (sub) => {
      try {
        await webpush.sendNotification({
          endpoint: sub.endpoint,
          keys: { p256dh: sub.p256dh, auth: sub.auth },
        }, JSON.stringify({ title, body, url }));
        sent++;
      } catch (err) {
        failed++;
        const statusCode = Number((err as { statusCode?: number })?.statusCode || 0);
        if (statusCode === 404 || statusCode === 410) {
          const { error: deleteError } = await db.from('pz_push_subscriptions').delete().eq('id', sub.id);
          if (!deleteError) removed++;
        }
      }
    }));
    return json({ ok: true, total: (subscriptions || []).length, sent, failed, removed });
  } catch (err) {
    return json({ error: err instanceof Error ? err.message : String(err) }, 500);
  }
});
