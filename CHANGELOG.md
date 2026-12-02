# Changelog — Phân hệ LMS (`PreSkool`, nhánh `HHieu`)

Ghi nhận các đợt cập nhật và nâng cấp hệ thống cho phân hệ **LMS (E-Learning)**.

---

## [2026-12-01] — Hoàn thiện Task 1.1 & Nâng cấp UX toàn bộ LMS

### Tính năng mới & Cải tiến
- **Task 1.1 — Sửa Tuần học & Học liệu (`LmsCourseSpace.tsx`):**
  - Thêm nút **Sửa** rõ ràng (kèm icon + chữ `Sửa`) cho từng Tuần học (`updateModule`) và từng Học liệu (`updateMaterial`), chỉ hiển thị với vai trò `TEACHER` (ẩn với `STUDENT` và `Admin Auditor`).
  - Modal sửa in-page điền sẵn dữ liệu cũ, lưu vào API + fallback `localStorage` (`lms_modules_<classId>`), kèm toast thông báo.
- **Chọn file từ thiết bị cho Học liệu (`LmsCourseSpace.tsx`):**
  - Bổ sung ô chọn file (`.pdf`, `.doc`, `.docx`, `.ppt`, `.pptx`, `.mp4`, `.webm`, `.zip`) ngay trong modal Thêm/Sửa Học liệu, tự động điền tên & định dạng.
  - File ≤ 2MB được lưu dạng Data URL trong `localStorage`; file > 2MB dùng link tạm `blob:` trong phiên (lưu vĩnh viễn trên server chờ API Upload Backend ở Task 1.3).
- **In-page Feedback, Phím `Esc` & Chống Spam (`LmsFeedback.tsx` + toàn bộ 6 sub-tab LMS):**
  - Thay thế toàn bộ `window.confirm` và `alert` của trình duyệt bằng `LmsConfirmModal` và `LmsToast`.
  - Thêm hook `useEscapeKey` để bấm **`Esc`** đóng mọi modal LMS.
  - Thêm component `LmsSubmitButton` (spinner `Loader2` + `"Đang xử lý..."` + `disabled` khi đang gửi) cho toàn bộ form trong LMS nhằm tránh bấm trùng/spam khi mạng chậm.
- **Tài liệu dự án:** Tạo `PROJECT_BRIEF.md` ở thư mục gốc làm tài liệu chuẩn cho toàn bộ phân hệ LMS.

---

## [2026-11-30] — Hợp nhất nhánh, Sửa lỗi đa vai trò, Phần A & Phần B

### Tính năng mới (`83e28a7`, `1b2051f`, `4a0e84c`, `c85f43e`)
- **Phần B:**
  - Xuất CSV bảng điểm quá trình (`LmsGradebook.tsx`, hỗ trợ UTF-8 BOM mở trực tiếp bằng Excel).
  - Xem chi tiết đáp án đúng/sai sau khi nộp Quiz (`LmsQuizzes.tsx`).
  - Chuông thông báo LMS (`getNotifications` / `markNotificationRead`) trên header của `LmsTab.tsx`.
- **Phần A:**
  - Bổ sung 5 API CRUD trong `lms.service.ts` (`deleteAssignment`, `updateQuiz`, `deleteQuiz`, `updateQuestionBank`, `deleteQuestionBank`).
  - Bỏ dữ liệu bài nộp demo NestJS cứng ở `LmsAssignments.tsx`, liên thông luồng Sinh viên nộp → Giảng viên chấm Rubric, thêm Sửa/Xóa Bài tập.
  - Thêm Sửa/Xóa Đề thi & Câu hỏi ngân hàng kèm lưu `localStorage` theo lớp ở `LmsQuizzes.tsx`.

### Sửa lỗi & Hợp nhất (`56e502d`, `904c601`, `a664db5`)
- Gộp toàn bộ `HPhuoc` (`TKhoa`, `main`, Teams & WebRTC) về `HHieu` và xử lý 5 conflict LMS.
- Sửa 40 lỗi `react-hooks/rules-of-hooks` ở `AdvisorTab`, `StudentDirectoryTab`, `TuitionTab`, `RegistrationTab`.
- Sửa `"Invalid Date"` / thiếu `key` ở `LmsCalendarAnnouncements`, ẩn hóa đơn SV khác ở `TuitionTab`, ẩn nút `Nộp Bài Tập` với GV/Admin ở `LmsAssignments`, ẩn mục `Tổng Quan` rỗng ở `Sidebar`, và batch fetch phòng họp ở `TeamsMeetingsHub`.
