# Screen Share Annotation Plugin (BigBlueButton 3.0)

Plugin HTML5 chính thức (`bigbluebutton-html-plugin-sdk@0.0.104`) bổ sung khả năng vẽ/chú thích trực tiếp lên vùng video **Screen Share** trong phòng học BigBlueButton 3.0 của Kotora.

## Tính năng MVP

- **Người trình bày (Presenter)**:
  - Nút bật/tắt **Vẽ chú thích** ở góc trên bên trái khung Screen Share (`ScreenshareHelperItemPosition.TOP_LEFT`), không đè nút chuyển kích thước/fullscreen (`TOP_RIGHT`) hay nút **Mở camera nổi** (`theme/presenter-pip.js` ở giữa-dưới).
  - Tự động mở rộng preview màn hình chia sẻ của Presenter từ `25%` lên `100%` khi bật chế độ vẽ.
  - Thanh công cụ nổi ở giữa-trên: **Bút vẽ (Pen)**, **Mũi tên (Arrow)**, **Hình chữ nhật (Rect)**, **Hình tròn/Elip (Ellipse)**, **Tẩy từng nét (Eraser)**, **Hoàn tác (Undo / Ctrl+Z)**, **Xóa tất cả (Clear All)**, **6 màu tương phản**, **3 mức độ dày nét**, **Thoát vẽ (Esc)**.
- **Học viên (Viewer — Desktop & Flutter WebView)**:
  - Nhìn thấy nét vẽ đồng bộ gần thời gian thực (live draft 150ms + chốt nét khi thả bút).
  - Tọa độ chuẩn hóa theo **vùng pixel video thực tế** (`videoWidth`/`videoHeight`, xử lý cả letterbox dọc trên mobile lẫn pillarbox ngang), không lệch khi thay đổi kích thước cửa sổ hoặc xoay màn hình.
  - Học viên không thể gửi/xóa nét vẽ: backend `akka-bbb-apps` xác thực quyền từ `manifest.json` (`pushPermission: ["presenter"]`, `replaceOrDeletePermission: ["presenter", "moderator"]`).
- **Vòng đời & Cô lập**:
  - Tự động tắt chế độ vẽ, dọn canvas và reset DataChannel khi dừng chia sẻ màn hình, đổi stream mới, hoặc đổi người trình bày.
  - Dữ liệu cô lập theo `meetingId` của BBB và `streamId` của từng phiên chia sẻ.

> **Lưu ý phạm vi MVP:**
> - Đây là lớp vẽ trong tab trình duyệt BBB, **không vẽ nổi lên desktop Windows/macOS** bên ngoài trình duyệt.
> - Nét vẽ live overlay **không tự động ghi vào bản ghi (recording)** bài giảng.

---

## Cấu trúc mã nguồn

- Mã nguồn plugin: `plugins/screenshare-annotation/`
- Bản build đóng gói sẵn (cài lên server không cần Node.js): `plugins-release/screenshare-annotation/`
- Script build & kiểm thử plugin: `scripts/build-plugins.sh`
- Script cài đặt & gỡ bỏ: `scripts/install-classroom.sh`, `scripts/apply-theme.sh`, `scripts/remove-theme.sh`

---

## Build lại từ mã nguồn (trên máy dev)

Yêu cầu Node.js >= 20 và Python 3:

```bash
bash scripts/build-plugins.sh
bash tests/classroom-install.sh
```

Lệnh `build-plugins.sh` sẽ chạy lần lượt: `tsc --noEmit` → `vitest run` → `webpack --mode production` → cập nhật `plugins-release/screenshare-annotation/` kèm `checksums.json`.

---

## Triển khai lên server BBB 3.0

### Cách 1: Bật cho toàn server (mặc định, chạy ngoài giờ học)

```bash
cd /opt/bbb
git pull origin main
sudo bash scripts/install-classroom.sh
```

Hoặc nếu server đã cài bản `client/release` trước đó và chỉ muốn cập nhật theme + plugin (có restart BBB để `bbb-web` nạp `pluginManifests`):

```bash
sudo bash scripts/apply-theme.sh
```

### Cách 2: Chế độ Canary (chỉ đặt file tĩnh lên server, thử trên 1 phòng test trước)

Đặt biến `ENABLE_SCREENSHARE_ANNOTATION=false` để cài bundle tĩnh tại `/var/www/bigbluebutton-default/assets/plugins/screenshare-annotation/` (phục vụ qua route `/plugins/` tích hợp sẵn CORS & miễn chặn SSRF của BBB 3.0) mà **chưa thêm vào `pluginManifests` toàn server** (lựa chọn này được lưu lại để hook `apply-config.sh` không tự bật ngoài ý muốn):

```bash
sudo ENABLE_SCREENSHARE_ANNOTATION=false bash scripts/apply-theme.sh --no-restart
```

Sau đó khi gọi API `/create` cho 1 phòng test, truyền thêm tham số:

```text
pluginManifests=[{"url":"https://online2.kotora.edu.vn/plugins/screenshare-annotation/manifest.json"}]
```

Khi test xong và muốn bật toàn server, chạy lại (ngoài giờ học):

```bash
sudo ENABLE_SCREENSHARE_ANNOTATION=true bash scripts/apply-theme.sh
```

---

## Kiểm tra sau khi triển khai

```bash
sudo nginx -t
sudo bbb-conf --check
grep '^pluginManifests=' /etc/bigbluebutton/bbb-web.properties
curl -fsSL https://$(hostname -f)/plugins/screenshare-annotation/manifest.json
```

Xác nhận trong JSON trả về:
- `requiredSdkVersion` khớp với `bigbluebutton-html-plugin-sdk` trên server (`jq -r '.dependencies["bigbluebutton-html-plugin-sdk"]' /usr/share/bigbluebutton/html5-client/package.json`).
- `javascriptEntrypointUrl` trỏ đúng về `https://<domain>/plugins/screenshare-annotation/KotoraScreenshareAnnotation-<hash>.js` và trả HTTP 200.

---

## Tắt nhanh / Rollback

- **Chỉ tắt plugin Annotation (giữ nguyên theme & client Kotora):**
  ```bash
  sudo ENABLE_SCREENSHARE_ANNOTATION=false bash scripts/apply-theme.sh
  ```
- **Gỡ toàn bộ theme + plugin về nguyên trạng:**
  ```bash
  sudo bash scripts/remove-theme.sh
  ```

---

## Lưu ý khi nâng cấp BBB 3.0

1. Kiểm tra phiên bản `bigbluebutton-html-plugin-sdk` mới của `bbb-html5`:
   ```bash
   jq -r '.dependencies["bigbluebutton-html-plugin-sdk"]' /usr/share/bigbluebutton/html5-client/package.json
   ```
2. Nếu phiên bản SDK tăng vượt phạm vi `~0.0.104` (ví dụ lên `0.1.x`), cập nhật `bigbluebutton-html-plugin-sdk` trong `plugins/screenshare-annotation/package.json` và `requiredSdkVersion` trong `plugins/screenshare-annotation/manifest.json`, chạy lại `bash scripts/build-plugins.sh` và kiểm thử trên máy thử.
