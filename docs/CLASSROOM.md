# Cài phòng học Kotora trên BBB 3.0

Dùng repo [ig-sol/bbb](https://github.com/ig-sol/bbb) cho cả hai cụm. Bản chạy sẵn trong `client/release` gồm client thường, Safari, các tệp phụ thuộc đã thay đổi và tiếng Việt. Các tài nguyên nền như SIP, phông chữ BBB và thư viện xử lý video do gói BBB cung cấp. Máy tham chiếu dùng `bbb-html5 1:3.0-1677`. Script kiểm tra dòng 3.0, cần thử lại nếu phiên bản gói khác máy tham chiếu.

## Cài máy mới

1. Chuẩn bị Ubuntu 22.04, tên miền riêng, HTTPS, firewall và NAT theo [hướng dẫn BBB 3.0](https://docs.bigbluebutton.org/3.0/administration/install/) và các bước đầu trong [README](../README.md). Kiểm tra `sudo bbb-conf --check` trước khi tùy chỉnh.
2. Trong bản clone, kiểm tra `theme/branding.json`, `config/classroom.yml` và `config/prejoin-lms.nginx`. Proxy chuyển đường dẫn `/prejoin/` tới LMS tại `https://kotora.edu.vn`. LMS cần cho phép tên miền mới và đưa người dùng vào đúng máy đã kiểm tra thiết bị. Việc đánh dấu prejoin phụ thuộc đoạn chuyển trang `window.location.assign(payload.join_url);` của LMS.
3. Kiểm tra có Python 3, jq, gzip và [mikefarah/yq v4](https://github.com/mikefarah/yq/releases). Chạy ngoài giờ học vì lệnh cuối khởi động lại BBB.

```bash
cd /opt/bbb
dpkg-query -W bbb-html5
yq --version
sudo bash scripts/install-classroom.sh
```

Trình cài lưu cấu hình cũ trong `/var/backups/kotora-bbb.XXXXXXXX/bigbluebutton/`. Giữ riêng thư mục này vì có thể chứa khóa của máy. Cấu hình HTML5 đang có được ưu tiên khi ghép với các mặc định Kotora, sau đó script theme áp dụng thương hiệu và ngôn ngữ. Nếu tệp Nginx cùng tên khác nội dung, hãy đối chiếu thủ công. Tùy chọn `--no-restart` vẫn có thể reload Nginx. Thay đổi cấu hình BBB cần khởi động lại để có hiệu lực.

4. Đăng ký máy với Scalelite và LMS theo cấu hình môi trường. Cấp riêng secret API, TURN, TLS và thông tin lưu trữ. Xem [tích hợp LMS](LMS-INTEGRATION.md) và [worker bản ghi](RECORDING-PIPELINE.md). Repo không chứa dữ liệu lớp, bản ghi cũ hay thông tin đăng nhập của hai máy.

## Kiểm tra và khôi phục

```bash
sudo nginx -t
sudo bbb-conf --check
grep -E 'bundleHash|presenter-pip|mobile-chat' /usr/share/bigbluebutton/html5-client/index.html
```

Tạo phòng thử từ LMS. Kiểm tra prejoin một lần, mic, loa, camera, slide mặc định, slide dọc và toàn màn hình. Dùng điện thoại vào trước và sau khi chia sẻ màn hình để kiểm tra chiều xoay, khung camera và chat. Kiểm tra PiP trên trình duyệt hỗ trợ, rồi phát lại một bản ghi.

Hook `bbb-conf` áp dụng lại bản đã cài khi restart. Khi cập nhật client, chạy lại trình cài từ phiên bản repo đã duyệt. Trước khi nâng cấp BBB, kiểm tra tương thích trên máy thử. Nếu cài lỗi, script không tự hoàn tác. Để gỡ, chạy `sudo bash scripts/remove-theme.sh --no-restart`, đối chiếu và khôi phục `bbb-html5.yml`, `bbb-web.properties` từ bản sao trước lần cài tương ứng rồi chạy `sudo nginx -t && sudo bbb-conf --restart`. Tài nguyên có tên theo hash có thể còn trên đĩa sau khi gỡ.

## Build lại khi sửa mã nguồn

Cài đặt mặc định không cần Node hay repo riêng. Khi phát triển, dùng Git, curl, tar, Python 3, Node.js và npm (đã thử Node 24.13). Script tải mã BBB tại commit trong `client/upstream`, áp dụng `client/kotora.patch`, chạy npm ci và build cả hai trình duyệt. Có thể đặt `BBB_SOURCE` bằng đường dẫn tuyệt đối tới bản Git BBB chứa commit đó. Chọn thư mục đầu ra chưa tồn tại.

```bash
bash scripts/build-classroom.sh
BBB_CLASSROOM_RELEASE="$PWD/build/classroom" bash tests/classroom-install.sh
sudo BBB_CLASSROOM_RELEASE="$PWD/build/classroom" bash scripts/install-classroom.sh
```

Khi sửa mã BBB, tạo lại patch bằng `git diff --binary --cached "$(cat /path/to/bbb/client/upstream)" -- bigbluebutton-html5` sau khi stage các tệp nguồn cần thiết trong checkout của BBB. Cập nhật cả bản chạy sẵn và manifest sau khi kiểm thử. Giữ các mốc thay tên tài nguyên trong mẫu `client/release/index.html` đồng bộ với `client/install.py`. Không đưa tệp cấu hình riêng của server vào Git.

Chạy `bash tests/classroom-install.sh` để thử bản đóng gói trong thư mục tạm. Test mô phỏng dịch vụ hệ thống, kiểm tra cài đặt, hook và gỡ giao diện. Hai bộ test khác nằm trong [README](../README.md).
