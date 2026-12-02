# Changelog — Phân hệ LMS (`PreSkool`, nhánh `HHieu`)

Ghi nhận các đợt cập nhật và nâng cấp hệ thống cho phân hệ **LMS (E-Learning)**.

---

## [2026-12-02] — Kiểm toán P0 LMS, Đồng bộ API thật & Upload File (Task 1.3)

### Vấn đề đã gặp & Cách xử lý (`40cacf1`, `413630e`, `9df23b5` & bản sửa FE kế tiếp)
- **Lỗi 404 `/v1/lms/classes/:classId/modules` (`40cacf1`):**
  - *Vấn đề:* `LmsTab.tsx` gọi route `/modules` trong khi BE chỉ có `/space` (trước commit `a378dc1` của BE).
  - *Xử lý:* Chuyển `loadDataForClass` sang đọc `modules` và `syllabus` từ `lmsService.getCourseSpace(classId)` (sau đó BE `origin/main` cũng đã bổ sung thêm `/modules`).
- **Template giả `getInitialLmsDataForClass` & Cache Poisoning (`413630e`):**
  - *Vấn đề:* `LmsTab.tsx` tự sinh dữ liệu IT giả khi API rỗng và early-return từ `localStorage` không phân biệt `user.id`, đồng thời hiển thị số liệu giả (`94.7%`, `89.4%`) ở Admin Supervision.
  - *Xử lý:* Xóa hoàn toàn `getInitialLmsDataForClass`, luôn ưu tiên API thật kèm `loadSeqRef` chống race-condition; rỗng trả empty state thật; cache fallback gắn prefix `user.id`; tính KPI Admin Supervision từ dữ liệu lớp thật.
- **Lộ danh sách lớp của toàn trường cho SV/GV (`413630e`):**
  - *Vấn đề:* Dropdown chọn lớp ở `LmsTab.tsx` hiển thị toàn bộ lớp thay vì lọc theo vai trò.
  - *Xử lý:* Lọc `classes` trong `fetchClasses`: `ADMIN` thấy toàn bộ, `TEACHER` chỉ thấy lớp được phân công, `STUDENT` chỉ thấy lớp đã ghi danh.
- **Dữ liệu cứng & lỗi chống gian lận trong `LmsQuizzes.tsx` (`413630e`):**
  - *Vấn đề:* Hardcode 2 đề thi, 4 câu hỏi `'course-it-01'`, 3 thí sinh demo và không gọi `getQuestionBank` / `getQuizMonitoring`; sự kiện `visibilitychange` + `window.blur` nổ cùng lúc làm đếm trùng 1 lần chuyển tab thành 2 vi phạm.
  - *Xử lý:* Reset `quizzes`, `questions`, `monitoringList` về `[]`; gọi API thật `getQuizzes`, `getQuestionBank(courseId)`, `getQuizMonitoring(monitorQuizId)`; thêm cooldown `1000ms` (`lastCheatAtRef`) chống đếm trùng; xóa fallback `'course-it-01'` còn sót khi sửa câu hỏi.
- **Khóa chặt `isAdminAuditor` & Guard route `Dashboard.tsx` (`413630e`):**
  - *Vấn đề:* Chế độ Thanh tra (`isAdminAuditor`) vẫn bấm được một số nút tương tác; `Dashboard.tsx` chưa chặn `overview` / `teacher-overview` theo role.
  - *Xử lý:* Ẩn nút `Đánh dấu xong` (và khóa học liệu `isLocked`) ở `LmsCourseSpace.tsx`, khóa vote/bình luận/đánh dấu đúng/gắn video ở `LmsDiscussions.tsx`, ẩn `Gửi Cảnh Báo Nhắc Nhở` ở `LmsGradebook.tsx`, ẩn `Thi Thử`/`Mở Lại Lượt Thi` ở `LmsQuizzes.tsx`; thêm guard `isAdmin`/`isTeacher` và tự redirect về tab mặc định theo role ở `Dashboard.tsx`.
- **Task 1.3 — Upload File thật (`9df23b5`):**
  - *Vấn đề:* BE (`origin/main` `a378dc1`) vừa bổ sung `POST /api/v1/lms/upload` (tối đa 25MB) và `multipart/form-data` cho học liệu/nộp bài, trong khi FE vẫn dùng `FileReader`/`URL.createObjectURL` tạm và chưa có ô tải file nộp bài.
  - *Xử lý:* Thêm `lmsService.uploadFile(file)` + hỗ trợ `FormData` trong `lms.service.ts`; tích hợp upload thật ở modal học liệu (`LmsCourseSpace.tsx`) và modal nộp bài (`LmsAssignments.tsx`).
- **Chống nuốt lỗi API khi ghi dữ liệu:**
  - *Vấn đề:* Một số hàm ghi (`handleSubmitAssignment`, `handleGradeSubmit` ở `LmsAssignments.tsx`; `handleCreateMaterial` ở `LmsCourseSpace.tsx`; `handleSyncToErp` ở `LmsGradebook.tsx`) dùng `catch { // fallback }` khiến lỗi từ BE (quá hạn nộp, 403/500) bị nuốt và báo thành công giả.
  - *Xử lý:* Bắt lỗi trả về `err?.response?.data?.message` qua `showToast(..., 'error')` và dừng cập nhật giả; gắn prefix `user.id` cho cache `lms_groups` và `lms_submissions`.

### Vấn đề còn mở phía Backend (`PreSkool-BE` `origin/main` `a378dc1`)
- **4 route Sửa/Xóa Quiz & Question Bank** (`PUT/DELETE /v1/lms/question-bank/:questionId`, `PUT/DELETE /v1/lms/quizzes/:quizId`) chưa có trên `origin/main` (hiện mới có ở nhánh local `feat/lms-crud-sync`, commit `3c926bd` chưa push).
- **Lưu file đĩa `/uploads/lms/...`:** chạy ổn trên localhost/VPS, nhưng nếu deploy Vercel serverless sẽ cần chuyển sang Cloud Storage (S3/Cloudinary/Supabase) để giữ file lâu dài.
- **Kiểm tra đạo văn (Plagiarism):** chưa triển khai ở cả BE và FE.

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
