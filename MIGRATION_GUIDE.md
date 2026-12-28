# Hướng dẫn Di trú Dữ liệu & Triển khai Bảo mật (Wave 1 — `SEC-01` → `SEC-12`)

> **QUAN TRỌNG:** Không chạy trực tiếp script lên Firebase production khi chưa sao lưu. Quy trình dưới đây tách riêng bước chuẩn bị dữ liệu và bước triển khai `database.rules.json` để đảm bảo **không gián đoạn (zero-downtime)** cho dữ liệu thật của nhóm 2X18.

---

## 1. Tóm tắt thay đổi cấu trúc RTDB

| Nhánh cũ | Nhánh mới / chuẩn hóa | Lý do bảo mật |
|---|---|---|
| `/` (root `.read`/`.write`) | **Đã xóa hoàn toàn**; reset mùa dùng multi-path `update` vào `gamif_seasons`, `2x18_contributions`, `gamif_awards` | `SEC-01` — Ngăn `core` leo thang lên `super_admin` và đọc/xóa `2x18_ai_chats/$uid`. |
| `2x18_members/$key` (trộn PII + public) | Tách làm 3 phần tương thích ngược:<br>• `2x18_members/$uid` (chỉ thông tin định danh/vai trò/trạng thái; chỉ chủ sở hữu + Core đọc)<br>• `2x18_members_public/$uid` (hồ sơ công khai: `id, uid, fullName, avatarUrl, role, status, mssv, gender`)<br>• `2x18_members_private/$uid` (PII nhạy cảm: `cccd, bank, phone, phoneFamily, address, dob, email...`; chỉ chủ sở hữu + Core đọc) | `SEC-03` & `SEC-06` — Không lộ CCCD, STK ngân hàng, SĐT người thân cho thành viên khác. |
| `2x18_docs/$sid/$id` (`private: true`) | Di chuyển sang `2x18_docs_private/$sid/$id` (chỉ Core và SME môn đó đọc/ghi) | `SEC-03` & `SEC-08` — Tài liệu nội bộ tách khỏi nhánh công khai và không bật chia sẻ công khai Drive. |
| `2x18_votes/.../votes` & `2x18_attendance/.../present` (mảng `["u1"]`) | Chuẩn hóa sang map theo UID `{ "u1": true }` (client đọc hỗ trợ cả hai định dạng) | `SEC-02` — Cho phép RTDB rules khóa quyền ghi chính xác theo `$uid === auth.uid`. |
| `2x18_reports` | Thêm `.indexOn: ["status", "authorId"]` và query-based rules | `SEC-03` — Thành viên thường chỉ đọc bài `approved` và bài `pending` của chính mình. |

---

## 2. Thứ tự triển khai an toàn trên Production

### Bước 1 — Sao lưu dữ liệu thật
1. Mở **Firebase Console → Realtime Database → Data**.
2. Chọn menu `⋮` ở cấp root `/` → **Export JSON** → lưu thành `backup-YYYY-MM-DD.json` ở máy cục bộ (KHÔNG commit file backup vào Git!).

### Bước 2 — Chạy thử và sinh bản di trú ngoại tuyến
```bash
# Kiểm tra trước ở chế độ dry-run (không ghi file)
node scripts/migrate-rtdb-security.mjs --input backup-YYYY-MM-DD.json --dry-run

# Sinh file JSON đã di trú để rà soát diff
node scripts/migrate-rtdb-security.mjs --input backup-YYYY-MM-DD.json --output migrated-YYYY-MM-DD.json
```
Kiểm tra kỹ trong `migrated-YYYY-MM-DD.json`:
- Toàn bộ thành viên đang hoạt động (`active`) đều có bản ghi tại `2x18_members/<uid>`, `2x18_members_public/<uid>` (không chứa `cccd`/`bank`/`phone`) và `2x18_members_private/<uid>`.
- Không còn thành viên nào dùng khóa số legacy (`"0"`, `"1"`,...) chưa khớp `uid` Firebase Auth.

### Bước 3 — Triển khai mã ứng dụng trước (tương thích ngược)
1. Deploy mã ứng dụng mới (đọc được cả nhánh cũ lẫn nhánh mới, tự chuẩn hóa khi ghi).
2. Nếu dùng Vercel cho `/api/ai`, cấu hình thêm biến môi trường (tùy chọn nhưng khuyến nghị cho rate-limit tập trung):
   - `UPSTASH_REDIS_REST_URL`
   - `UPSTASH_REDIS_REST_TOKEN`
   - Đảm bảo `DEEPSEEK_API_KEY`, `FIREBASE_WEB_API_KEY`, `FIREBASE_DATABASE_URL` đã được thiết lập trong **Vercel Project Settings → Environment Variables**.

### Bước 4 — Nạp dữ liệu đã chuẩn hóa & xuất bản `database.rules.json`
1. Nhập (Import JSON) các nhánh đã chuẩn hóa (`2x18_members`, `2x18_members_public`, `2x18_members_private`, `2x18_docs`, `2x18_docs_private`, `2x18_votes`, `2x18_attendance`) trong giờ thấp điểm.
2. Sao chép nội dung tệp `database.rules.json` vào **Firebase Console → Realtime Database → Rules** (hoặc `firebase deploy --only database`) và nhấn **Publish**.

### Bước 5 — Kiểm tra hậu triển khai
- Đăng nhập bằng 1 tài khoản `member` thường: xác nhận không còn banner lỗi `trash`, không thấy CCCD/STK của người khác, vẫn dùng bình thường Dashboard, Tasks, Subjects, Voting, Attendance, Reports, Vocab, AI Chat.
- Đăng nhập bằng `core` / `super_admin`: xác nhận xem đủ hồ sơ, bảng điểm nhóm, Thùng rác, phân tích AI sức khỏe nhóm (`early_warning`) và gợi ý giao task (`assign_task`).
- Kiểm tra HTTP Response Headers trên production có đầy đủ `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`.
