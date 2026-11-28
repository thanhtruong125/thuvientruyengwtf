# Thư Viện Truyện
Node.js 18+; không cần npm install. Chạy `node server.js`, mở http://localhost:3000.

## Dữ liệu khi chạy

Truyện, ảnh bìa, âm thanh, lượt tim và bình luận được lưu trong `.runtime/library/`. Git bỏ qua thư mục `.runtime/`. Lần khởi động đầu tiên, máy chủ sao chép dữ liệu hiện có từ `stories/` và `data/interactions.json`. Những lần sau dùng dữ liệu trong thư mục lưu trữ, kể cả khi bản deploy có dữ liệu khởi tạo khác.

Trên SnapDeploy, gắn ổ lưu trữ bền vững và đặt `APP_DATA_DIR` thành đường dẫn của ổ đó. Nếu bản đang chạy có dữ liệu mới hơn Git, sao lưu `stories/` và `data/interactions.json` từ bản đó trước khi deploy. Đặt bản sao vào `APP_DATA_DIR/library/stories/` và `APP_DATA_DIR/library/interactions.json` trước lần khởi động đầu tiên. Sao lưu cả thư mục `library/` định kỳ.

## Thêm truyện
Đăng qua Admin hoặc dừng máy chủ rồi chép HTML và ảnh bìa vào `.runtime/library/stories/`. Thêm object vào mảng `catalog.json` trong cùng thư mục, ví dụ:
```json
{"id":"nien-de","title":"Niên đế truyền kỳ","genre":"Cổ trang","description":"Một câu chuyện cung đình","file":"nien-de.html","cover":"nien-de.jpg"}
```
ID duy nhất, không đổi ID sau khi có tương tác. Có thể để cover rỗng. HTML được mở trong iframe sandbox, script và tài nguyên bên ngoài bị chặn; dùng CSS inline, ảnh local hoặc data URI. Chế độ tối áp dụng giao diện ngoài; A+/A− phóng to toàn trang truyện.

## Data
`interactions.json` trong thư mục lưu trữ ghi đồng bộ và đổi tên nguyên tử. Chỉ chạy một process Node trên ổ đĩa bền vững. Mỗi POST like cộng 1, tên người bình luận có thể trùng. Xóa bình luận bằng cách sửa JSON khi server đã dừng.

## Public
Deploy lên VPS có Node.js, chạy PORT=3000 node server.js sau reverse proxy HTTPS (Nginx/Caddy). Dùng process manager nếu cần. Không dùng hosting static thuần hoặc filesystem ephemeral. Chưa có moderation, rate limit hoặc realtime push; reload để thấy tương tác từ máy khác. Không đưa dữ liệu cá nhân vào truyện công khai nếu chưa được phép.

## Admin v2.1
Mặc định Admin bật, mật khẩu 123456. Khi deploy, đặt `ADMIN_PASSWORD` bằng mật khẩu riêng trong phần biến môi trường. Nếu chưa đặt biến này, máy chủ dùng mật khẩu trong `data/config.json`. Đặt `enabled: false` trong file này để tắt Admin. Khởi động lại máy chủ sau khi đổi cài đặt. Thư mục data không được phục vụ qua HTTP.

Nút Admin xuất hiện khi bật. Đăng nhập, chọn HTML (15 MB), ảnh PNG/JPG/WebP/GIF tùy chọn (5 MB), nhập metadata và đăng. Session cookie HttpOnly, SameSite Strict, hết hạn sau 8 giờ hoặc restart. Khi deploy HTTPS đặt thêm ADMIN_SECURE=1. Giới hạn 8 lần thử mật khẩu/phút theo IP kết nối (sau reverse proxy có thể dùng chung IP). Không có sửa/xóa truyện trên UI. Backup cả stories/ và data/. HTML chạy sandbox, không chạy JS. Ảnh phụ thuộc ngoài file HTML không được tự upload; nên dùng ảnh nhúng data URI. Không dùng nhiều process.

## v2.2
Danh sách ẩn mô tả, sắp xếp theo tim. Admin chọn truyện để sửa; bỏ trống file để giữ nguyên. Khi nâng cấp chỉ thay server.js và public/app.js, public/style.css; giữ data và stories. File cũ được giữ lại khi thay nội dung/ảnh.

## Nghe truyện

Trong phần Admin, có thể đính kèm tệp MP3, M4A hoặc WAV tối đa 50 MB khi đăng hoặc sửa truyện. Để thay âm thanh, chọn tệp mới. Để gỡ âm thanh, đánh dấu **Gỡ âm thanh hiện tại** rồi lưu. Trình phát xuất hiện trên trang đọc khi truyện có âm thanh.

Tệp âm thanh nằm trong `stories/` cùng các tệp truyện. Tệp cũ được giữ trên đĩa khi thay hoặc gỡ. Nếu có reverse proxy, đặt giới hạn dung lượng request đủ cho cả HTML, ảnh bìa và âm thanh trong cùng lần lưu. Máy chủ chấp nhận tối đa 164 MiB cho request đăng hoặc sửa truyện.

## Mã QR ủng hộ

Đặt ảnh mã QR nhận tiền ở `public/donate-qr.png`, `public/donate-qr.jpg` hoặc `public/donate-qr.jpeg` để ứng dụng tự nhận theo thứ tự này. Nếu dùng ảnh bên ngoài, đặt `DONATE_QR_URL` hoặc trường `donate.qrUrl` trong `data/config.json` thành đường dẫn HTTPS trực tiếp tới ảnh rồi khởi động lại máy chủ. Trang đọc hiển thị mục **Ủng hộ** khi ảnh QR tải thành công.
