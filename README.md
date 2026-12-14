# GWTF Hub
Với Node.js 20 trở lên, chạy `npm ci`, `npm run build` và `npm start`, rồi mở http://localhost:3000.

## Chuyến đi

Khi tạo hoặc sửa chuyến đi, bạn có thể đặt ảnh bìa, tên, ngày khởi hành và mô tả. Ai có liên kết chuyến đi đều có thể sửa thông tin, thay tệp và đổi chú thích. Thay tệp hoặc gỡ bìa chỉ cập nhật album. Tệp cũ vẫn nằm trong kho lưu trữ.

Mở Chuyến đi, tạo album và lưu liên kết để chia sẻ. Danh sách trên trình duyệt chỉ ghi nhớ những chuyến đã mở. Người có liên kết có thể xem, đăng ảnh, video và bình luận bằng tên tự nhập. Với kho riêng tư, liên kết xem tệp hết hạn sau một giờ. Tải lại album để lấy liên kết mới. Không đăng nội dung riêng tư nếu chưa được phép.

Trên Vercel, dùng cùng kết nối Redis với Chia tiền nhóm để lưu thông tin chuyến đi và bài đăng. Kết nối thêm Vercel Blob loại Private với dự án để cung cấp `BLOB_STORE_ID` và `BLOB_WEBHOOK_PUBLIC_KEY` cho máy chủ sử dụng OIDC, rồi deploy lại. Trình duyệt tải tệp trực tiếp bằng token tạm cho từng tệp. Giới hạn mỗi tệp là 200 MB. Các định dạng hỗ trợ gồm JPEG, PNG, WebP, GIF, MP4, WebM và MOV. Khả năng phát video phụ thuộc vào trình duyệt và codec.

Khi chạy local không có Redis hoặc Blob, dữ liệu của dịch vụ tương ứng được lưu trong `.runtime/trips/` và không tự chuyển lên Vercel. Chạy lại `npm run build` khi thay đổi SDK hoặc `trip-upload.js`.

## Dữ liệu khi chạy

Truyện, ảnh bìa và âm thanh nằm trong `stories/`. Deploy từ Git dùng phiên bản truyện của bản commit. Máy chủ cần quyền ghi vào `stories/` khi đăng hoặc sửa truyện.

Trên Vercel, lượt tim và bình luận dùng Redis. Kết nối database với Project và kiểm tra biến môi trường Production có `REDIS_URL` cho kết nối Redis trực tiếp, hoặc cặp REST `UPSTASH_REDIS_REST_URL` và `UPSTASH_REDIS_REST_TOKEN` hay `KV_REST_API_URL` và `KV_REST_API_TOKEN`. Nếu có cặp REST đầy đủ, app ưu tiên REST. Kết nối cần quyền ghi. Deploy lại sau khi cập nhật biến.

`data/interactions.json` là dữ liệu ban đầu cho mỗi truyện. Khi có lượt tim hoặc bình luận mới đầu tiên, máy chủ nhập dữ liệu ban đầu của truyện và ghi tương tác mới trong cùng một thao tác Redis. Các lần deploy sau ưu tiên dữ liệu đã có trong Redis. Nếu dùng chung database cho Preview và Production, đặt `REDIS_INTERACTIONS_PREFIX` riêng cho Preview. Khi chạy local mà chưa cấu hình Redis, app tiếp tục đọc và ghi file JSON.

## Thêm truyện
Đăng qua Admin hoặc dừng máy chủ rồi chép HTML và ảnh bìa vào `stories/`. Thêm object vào mảng `catalog.json` trong cùng thư mục, ví dụ:
```json
{"id":"nien-de","title":"Niên đế truyền kỳ","genre":"Cổ trang","description":"Một câu chuyện cung đình","file":"nien-de.html","cover":"nien-de.jpg"}
```
ID duy nhất, không đổi ID sau khi có tương tác. Có thể để cover rỗng. HTML được mở trong iframe sandbox, script và tài nguyên bên ngoài bị chặn; dùng CSS inline, ảnh local hoặc data URI. Chế độ tối áp dụng giao diện ngoài; A+/A− phóng to toàn trang truyện.

## Data
Ở chế độ lưu file local, máy chủ ghi `data/interactions.json` đồng bộ và đổi tên nguyên tử. Chỉ chạy một process Node khi dùng chế độ này. Mỗi POST like cộng 1, tên người bình luận có thể trùng.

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

## Chia tiền nhóm

Phần chia tiền cần Redis cả khi chạy local, dùng cùng biến kết nối với bình luận. Máy chủ dùng GET và EVAL để đọc, ghi và xoá các khoá `gwtf:groups:v1:*` không đặt thời hạn. Dùng cùng Redis qua các lần deploy để giữ dữ liệu.

Khi mở Chia tiền nhóm, trình duyệt tự chuyển các cuộc chia cũ lên Redis và giữ bản gốc trong `gwtf.groups.v1`. Danh sách liên kết đã mở vẫn nằm trong trình duyệt. Lưu liên kết riêng trước khi xoá dữ liệu trình duyệt. Ai có liên kết đều có thể xem, sửa và xoá cuộc chia. Tải lại trang để xem thay đổi từ người khác.
