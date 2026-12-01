# Thiệp mời Lễ Tốt Nghiệp

Landing page React/Vite, API Vercel Serverless Functions và MySQL trên Aiven.

## Chạy local

Tạo tệp `.env.local` ở thư mục gốc và khai báo `DATABASE_URL` theo định dạng ở phần Aiven bên dưới cùng khóa quản trị local:

```env
DATABASE_URL=mysql://USER:PASSWORD@HOST:PORT/DATABASE
ADMIN_KEY=lamadmin2026
```

Không commit `.env.local` lên Git.

```bash
npm install
npm run dev
```

Mở URL Vite hiển thị trong terminal (thường là `http://localhost:5173`). Middleware trong `vite.config.js` chuyển `/api/wishes` trực tiếp đến `api/wishes.js`, nạp `DATABASE_URL` và `ADMIN_KEY` từ `.env.local`, hỗ trợ GET/POST/DELETE; không cần Vercel CLI để test local.

## Cấu hình Aiven MySQL

API tự chạy lệnh `CREATE TABLE IF NOT EXISTS` trước khi truy vấn dữ liệu, nên không cần tạo bảng thủ công nếu đây là database mới. Nếu muốn tạo sẵn hoặc kiểm tra schema trong SQL Editor của Aiven, lệnh tương ứng là:

```sql
CREATE TABLE IF NOT EXISTS wishes (
  id INT AUTO_INCREMENT PRIMARY KEY,
  sender_name VARCHAR(100) NOT NULL,
  message TEXT NOT NULL,
  image_data MEDIUMTEXT NULL,
  ip_hash VARCHAR(64),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

Nếu bảng `wishes` đã tồn tại từ schema cũ và chưa có cột `image_data`, `CREATE TABLE IF NOT EXISTS` không tự thêm cột này. Chạy câu lệnh sau một lần trên Aiven:

```sql
ALTER TABLE wishes
  ADD COLUMN image_data MEDIUMTEXT NULL;
```

Thêm biến môi trường `DATABASE_URL` trong Vercel Project Settings (và `.env.local` khi phát triển), theo định dạng:

```text
mysql://USER:PASSWORD@HOST:PORT/DATABASE
```

Mật khẩu có ký tự đặc biệt cần URL-encode. API dùng TLS với `rejectUnauthorized: false`; không đưa thông tin kết nối vào mã nguồn hoặc Git.

## Triển khai

Import repository vào Vercel, đặt `DATABASE_URL` và `ADMIN_KEY` trong Project Settings → Environment Variables, sau đó deploy. Dùng khóa ngẫu nhiên mạnh cho `ADMIN_KEY` trên môi trường production; không dùng khóa mẫu local ở trên. `vercel.json` gửi yêu cầu `/api/*` tới Serverless Functions và các đường dẫn trang về `index.html`. Thêm ảnh chân dung của Hoàng Lâm tại `public/avatar.jpg`; nếu chưa có ảnh, trang sẽ hiển thị vùng ảnh thay thế.

Để mở chế độ quản trị ẩn, truy cập trang với `?admin=true`, nhập `ADMIN_KEY` rồi dùng nút thùng rác trên lời chúc cần xóa. Khóa được lưu trong `sessionStorage` của tab hiện tại; chọn “Thoát Admin” để xóa khóa và đóng chế độ này.

## Tuỳ chỉnh

- Sửa mảng `SCHEDULE` ở đầu `src/App.jsx` để đổi lịch trình.
- Sửa hằng số `FOOTER_MESSAGE` ở đầu `src/App.jsx` để đổi lời cảm ơn.
- Sửa `EVENT_DATE` và địa chỉ/bản đồ ở đầu `src/App.jsx` khi cần cập nhật thông tin.

API chỉ nhận tên tối đa 100 ký tự và lời chúc tối đa 500 ký tự, loại bỏ thẻ HTML, giới hạn mỗi IP tối đa 3 lời chúc trong 10 phút và yêu cầu cách nhau ít nhất 30 giây. Ảnh đính kèm được nén ở trình duyệt xuống JPEG tối đa 150 KB và API chỉ nhận Data URL ảnh JPEG/PNG/WebP có độ dài tối đa 300.000 ký tự. IP chỉ được lưu dưới dạng SHA-256; frontend cũng áp dụng cooldown 30 giây qua `localStorage`.
