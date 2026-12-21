PEAKZONE - TRIỂN KHAI EDGE FUNCTION pz-send-push

1) Trong Supabase > Edge Functions > Secrets, cần có:
   VAPID_PRIVATE_KEY = Private Key của cặp VAPID MỚI (không gửi cho ai)
   VAPID_PUBLIC_KEY  = Public Key mới đã gửi trong ChatGPT
   PUSH_ADMIN_TOKEN  = token ngẫu nhiên do bạn tự tạo

2) Deploy function theo thư mục:
   supabase/functions/pz-send-push/index.ts
   Tên function chính xác: pz-send-push

   Có thể deploy bằng Supabase CLI:
   supabase functions deploy pz-send-push

3) Function dùng các biến môi trường Supabase mặc định:
   SUPABASE_URL và SUPABASE_SERVICE_ROLE_KEY.
   Không đưa service role key vào website hoặc chia sẻ trong chat.

4) Sau khi deploy, website gọi function bằng header x-pz-admin-token.
   Khi gửi thành công, response có total, sent, failed, removed.

LƯU Ý:
- Bản này xử lý gửi thủ công đến tất cả subscription theo court_code.
- Chưa bật tự động đặt sân/nhắc lịch/hủy/sự kiện/lời mời. Cần nối chính xác vào schema và luồng dữ liệu hiện có trước khi bật để tránh gửi nhầm hoặc gửi trùng.
- Do đã đổi VAPID key, các thiết bị đăng ký bằng public key cũ cần hủy subscription cũ và đăng ký lại.
