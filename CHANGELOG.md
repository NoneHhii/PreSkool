# Changelog — Phân hệ LMS (`PreSkool`, nhánh `HHieu`)

Ghi nhận các đợt cập nhật và nâng cấp hệ thống cho phân hệ **LMS (E-Learning)**.

---

## [2026-12-03] — Hoàn thiện Đồng bộ BE `058e009`, Upload 4MB & Dọn Repo

### Cập nhật Frontend (`a452f78` và bản hoàn thiện cuối)
- **Đồng bộ Vote Diễn đàn (`a452f78`):** `LmsDiscussions.tsx` đọc trực tiếp `data.upvotes` trả về từ `POST /v1/lms/forum/vote` và lưu trạng thái `hasVoted` theo `user.id` vào `localStorage`, tránh nhảy số khi F5.
- **Đồng bộ Upload File khớp BE Vercel (`058e009:src/config/upload.ts`):**
  - Hạ giới hạn dung lượng phía FE ở `LmsCourseSpace.tsx` và `LmsAssignments.tsx` từ `4.5MB` xuống **`4MB`** (khớp `MAX_UPLOAD_FILE_SIZE_MB = 4` trên Vercel serverless).
  - Đồng bộ thuộc tính `accept` theo đúng danh sách `ALLOWED_COURSE_EXTENSIONS` của BE (`.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.csv,.md,.zip,.rar,.7z,.png,.jpg,.jpeg,.webp,.gif,.mp4,.webm,.mp3,.json`).
  - **Kiểm thử live trên production (`https://pre-skool-be.vercel.app/api/v1/lms/upload`):** `POST` trả `201 Created`, `provider: "CLOUDINARY"`, link `https://res.cloudinary.com/...` mở trực tiếp đạt HTTP `200 OK` đúng nội dung tệp.
- **Bổ sung ô Hẹn giờ mở khóa học liệu (`unlockAt`):** Thêm trường `datetime-local` trong modal tạo/sửa học liệu ở `LmsCourseSpace.tsx`, tự động chuẩn hóa ISO 8601 (`z.string().datetime()`) khi gửi lên BE.
- **Dọn `README.md`:** Xóa 33 dòng template mặc định của Vite ở đầu file để tài liệu bắt đầu trực tiếp từ `# 🎓 School Management System`.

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
- **Task 1.3 — Upload File thật (`9df23b5`, cập nhật giới hạn `4.5MB`):**
  - *Vấn đề:* BE (`origin/main` `a378dc1` -> `0f36dee`) bổ sung `POST /api/v1/lms/upload` (hỗ trợ Cloudinary, giới hạn payload Vercel `4.5MB`) và `multipart/form-data` cho học liệu/nộp bài, trong khi FE vẫn dùng `FileReader`/`URL.createObjectURL` tạm và chưa có ô tải file nộp bài.
  - *Xử lý:* Thêm `lmsService.uploadFile(file)` + hỗ trợ `FormData` trong `lms.service.ts`; tích hợp upload thật (giới hạn `4.5MB` khớp Vercel serverless) ở modal học liệu (`LmsCourseSpace.tsx`) và modal nộp bài (`LmsAssignments.tsx`).
- **Chống nuốt lỗi API khi ghi dữ liệu:**
  - *Vấn đề:* Một số hàm ghi (`handleSubmitAssignment`, `handleGradeSubmit` ở `LmsAssignments.tsx`; `handleCreateMaterial` ở `LmsCourseSpace.tsx`; `handleSyncToErp` ở `LmsGradebook.tsx`) dùng `catch { // fallback }` khiến lỗi từ BE (quá hạn nộp, 403/500) bị nuốt và báo thành công giả.
  - *Xử lý:* Bắt lỗi trả về `err?.response?.data?.message` qua `showToast(..., 'error')` và dừng cập nhật giả; gắn prefix `user.id` cho cache `lms_groups` và `lms_submissions`.

### Trạng thái đồng bộ Backend (`PreSkool-BE` `origin/main` `0f36dee`) & Kết quả rà soát toàn diện LMS
- **Đã khớp 57/57 API LMS** giữa `lms.service.ts` và BE (`0f36dee` đã bổ sung đủ 4 route Sửa/Xóa Quiz & Question Bank, `requireNotAuditor`, `"ADMIN"` cho `/my-calendar`, `getSupervisionSummary`, `sendAtRiskReminders`, và upload Cloudinary).
- **Đã hoàn tất xử lý trọn bộ 3 cụm sửa lỗi P0/P1/P2 + 7 lỗi phát hiện qua kiểm thử E2E trên nhánh `HHieu`:**
  - *Cụm 1 (`6e73ffc` — Contract BE & Sổ điểm):* Bổ sung `classId`/`reason`/`studentIds` trong `lms.service.ts`; thêm `getGradeWeights`, `sendAtRiskReminders`, `getSupervisionSummary`; sửa `LmsGradebook` map đúng `weightConfig`/`avgQuiz`/`avgAssign`/`myGrade`, bỏ fallback `rosterGrades[0]`, nối `getAnalytics` & `sendAtRiskReminders`.
  - *Cụm 2 (`4013a6b`, `fad84a7`, `79b082f` — Thi Online, Bài tập & Điều hướng lớp):* `LmsQuizzes` lấy `attemptId` & câu hỏi thật từ `startQuiz`, nộp lấy điểm thật từ `submitQuiz`, bổ sung `openTime`/`closeTime`/`questionMatrix`, dropdown giám sát & sửa timer; `LmsAssignments` sửa nút Thanh tra Auditor + khóa input, map `res.data.data` & ISO dates, hiển thị điểm/nhận xét cho SV, chặn nộp rỗng & fix nhóm; `LmsTab` giữ nguyên lớp đang chọn sau refresh, xử lý `0` lớp & nối `getSupervisionSummary`.
  - *Cụm 3 (`a43e6d8`, `40b6acb`, `a6912fd` — Diễn đàn, Lịch & Học liệu):* Xóa toàn bộ dữ liệu demo cứng ở `LmsDiscussions` & `LmsCalendarAnnouncements`, gọi `getForumThreadDetail`, gọi `getMyCalendar` cho cả 3 vai trò, khóa Auditor (nút Ghim & tick Lịch); sửa lỗi Enter xuống dòng ở CLOs/Textbooks, bỏ Syllabus mẫu cứng, validate 100% tỷ trọng, và bỏ nuốt lỗi `catch {}` ở `LmsCourseSpace`.
  - *Sửa 7 lỗi sau kiểm thử E2E 3 vai trò (Admin/Auditor, Giảng viên, Sinh viên):*
    1. `LmsGradebook.tsx`: mở lại phần hiển thị Bảng điểm & Phân tích (chỉ đọc) cho `isAdminAuditor`, reset `rawRoster` khi đổi lớp, thêm empty state cho danh sách At-Risk.
    2. `LmsTab.tsx`: đọc đúng `data.classes` (`modulesCount`, `assignmentsCount`, `quizzesCount`, `enrolledStudents`) từ `GET /admin/supervision-summary`, và reset state ngay khi đổi lớp để tránh bắn request cho bài tập lớp cũ.
    3. `LmsCourseSpace.tsx` & `LmsAssignments.tsx`: tách `onUpdateModules` / `onUpdateAssignments` ra khỏi updater của `setState` để hết cảnh báo React `setState-in-render`.
    4. `LmsDiscussions.tsx`: hiển thị đúng họ tên thật của người đăng sau khi tạo thread/comment thay vì `"Người dùng"`.
    5. `LmsCalendarAnnouncements.tsx`: thêm phân trang `Xem thêm` (25 mục/lần) tránh treo DOM với 1.545 lịch Admin và cache `sessionStorage` theo `user.id` tránh tụt về `(0)` khi đổi lớp.
    6. Chuẩn hóa câu chữ empty state & badge theo vai trò (`Chế độ Thanh tra` khi chưa có đề cương, ẩn hướng dẫn GV ở tab Nhóm với SV).
- **Vấn đề còn mở phía BE (`PreSkool-BE` `0f36dee`) cần phối hợp xử lý:**
  - Lộ `passwordHash` trong `GET /v1/lms/quizzes/:id/monitoring`.
  - `POST /v1/lms/forum/vote` trả `400 Bad Request`.
  - `GET /v1/lms/classes/:id/analytics` gắn cờ 100% SV chưa có điểm (`processScore: null`) vào `atRiskStudents`.
  - `GET /assignments` trả `maxFileSizeMb: 50` (lệch giới hạn `4.5MB` trên Vercel Serverless).
  - Kiểm tra đạo văn (Plagiarism): chưa triển khai ở cả BE và FE.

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
