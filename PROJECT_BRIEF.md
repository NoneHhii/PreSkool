# PreSkool — Phân hệ LMS (E-Learning)

## 1. Tổng quan
- **Web này là gì:** Phân hệ **LMS (Learning Management System)** nằm trong hệ thống quản trị trường học **PreSkool** (nhánh phát triển `HHieu`).
- **Dành cho ai:**
  - **Admin (Quản trị viên):** Giám sát ma trận tuân thủ học liệu của các lớp học phần và thanh tra chi tiết ở chế độ chỉ đọc (`Admin Auditor`).
  - **Giảng viên (`TEACHER`):** Quản lý đề cương, tuần học, học liệu, giao/sửa/xóa và chấm điểm bài tập theo Rubric, quản lý đề thi Quiz & ngân hàng câu hỏi, giám sát phòng thi, hỏi đáp, cấu hình trọng số & xuất sổ điểm.
  - **Sinh viên (`STUDENT`):** Theo dõi tiến độ học liệu, nộp bài tập, tham gia nhóm đồ án, làm bài thi Quiz (có chống gian lận), xem lại đáp án, hỏi đáp, xem sổ điểm cá nhân và lịch deadline.
- **Giải quyết vấn đề gì:** Số hóa toàn bộ quy trình dạy – học – kiểm tra – đánh giá quá trình của từng lớp học phần trên một giao diện tập trung, đồng bộ với hệ thống đào tạo/ERP của trường.

---

## 2. Tình trạng hiện tại
### Đã làm xong (trên nhánh `HHieu`)
- Hợp nhất code nền từ `main`, `TKhoa`, `HPhuoc` và xử lý sạch 40 lỗi `react-hooks/rules-of-hooks` (`oxlint`: **0 errors**, `npm run build`: **PASS**).
- Hoàn thiện 6 phân hệ LMS cốt lõi: `LmsCourseSpace`, `LmsAssignments`, `LmsQuizzes`, `LmsDiscussions`, `LmsGradebook`, `LmsCalendarAnnouncements`.
- Bổ sung CRUD Sửa/Xóa cho **Bài tập**, **Đề thi Quiz**, **Ngân hàng câu hỏi** và 5 API tương ứng trong [lms.service.ts](file:///d:/WWW/PreSkool/src/services/lms.service.ts).
- Bỏ bài nộp demo NestJS cứng; liên thông luồng Sinh viên nộp → Giảng viên chấm Rubric; thêm **Xuất CSV Sổ điểm**, **Xem chi tiết đáp án sau khi nộp Quiz**, và **Chuông thông báo LMS**.
- Thay thế toàn bộ hộp thoại mặc định của trình duyệt (`window.confirm` / `alert`) bằng **Modal xác nhận in-page** và **Toast thông báo in-page** ([LmsFeedback.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsFeedback.tsx)) cho mọi thao tác CRUD.
- **Task 1.1 (Đã xong):** Đã bổ sung nút **Sửa** và modal sửa in-page cho Tuần học (`updateModule`) & Học liệu (`updateMaterial`) trong [LmsCourseSpace.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsCourseSpace.tsx), chỉ hiện với `TEACHER`.
- **Task 1.2 (Đã xong):** Đã nối danh sách sinh viên thật của lớp (`classStudents` từ `academicService.getClasses()`) vào [LmsGradebook.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsGradebook.tsx) và [LmsAssignments.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsAssignments.tsx), bỏ danh sách 5 SV demo cứng và bổ sung empty state khi lớp chưa có SV.

### Đang dở dang / Còn thiếu
- Học liệu & Nộp bài tập hiện chỉ nhận URL/link và mô tả text (chọn file từ máy ở `LmsCourseSpace` là tạm trên FE), chưa có API upload file lên server (Task 1.3).

---

## 3. Tình trạng Backend
- **URL Production:** `https://pre-skool-be.vercel.app/api` (qua `VITE_API_URL` trong `.env` / `src/services/api.ts`).
- **Trạng thái thực tế đã ghi nhận:** `GET /api/v1/lms/classes/:id/modules` trả `404 Not Found`; `GET /api/v1/lms/my-calendar` trả `403 Forbidden` với vai trò `TEACHER` (FE đã chặn chỉ gọi với `STUDENT`).
- **Danh sách endpoint trong [lms.service.ts](file:///d:/WWW/PreSkool/src/services/lms.service.ts) đang có fallback (`try/catch` hoặc `.catch()`) trên Frontend:**
  - **Học liệu & Đề cương (`LmsTab.tsx`, `LmsCourseSpace.tsx`):** `getCourseSpace`, `getModules`, `updateSyllabus`, `createModule`, `deleteModule`, `createMaterial`, `deleteMaterial`, `updateMaterialProgress` → fallback về `localStorage` (`lms_modules_<classId>`, `lms_syllabus_<classId>`) và template `getInitialLmsDataForClass`.
  - **Bài tập & Nhóm (`LmsTab.tsx`, `LmsAssignments.tsx`):** `getAssignments`, `createAssignment`, `updateAssignment`, `deleteAssignment`, `getAssignmentGroups`, `autoSplitGroups`, `joinGroup`, `getSubmissions`, `submitAssignment`, `gradeSubmission` → fallback về `localStorage` (`lms_assignments_<classId>`, `lms_submissions_<assignmentId>`) hoặc mảng nhóm mẫu.
  - **Khảo thí Quiz (`LmsQuizzes.tsx`):** `getQuizzes`, `createQuiz`, `updateQuiz`, `deleteQuiz`, `addQuestionBank`, `updateQuestionBank`, `deleteQuestionBank`, `startQuiz`, `saveQuizAnswer`, `logCheating`, `submitQuiz`, `reopenQuizAttempt` → fallback về `localStorage` (`lms_quizzes_<classId>`, `lms_questions_<classId>`) và state demo.
  - **Thảo luận & Lớp học ảo (`LmsDiscussions.tsx`):** `getForumThreads`, `createForumThread`, `createForumComment`, `voteForum`, `pinForumThread`, `markCommentResolved`, `getVirtualClassrooms`, `createVirtualClassroom`, `updateRecording` → fallback về state demo.
  - **Sổ điểm & Lịch/Thông báo (`LmsGradebook.tsx`, `LmsCalendarAnnouncements.tsx`, `LmsTab.tsx`):** `getGradebook`, `updateGradeWeights`, `syncToErp`, `getMyCalendar`, `getAnnouncements`, `createAnnouncement`, `getNotifications`, `markNotificationRead` → fallback về state demo / bỏ qua êm khi lỗi.
- **Backend stack / Database:** `[CHƯA RÕ]` (Repo hiện tại chỉ chứa mã nguồn Frontend).

---

## 4. Tech stack
- **Frontend:** React `19.2.8`, TypeScript `~6.0.2`, Vite `^8.2.0`, Tailwind CSS `^4.3.3`, React Router DOM `^7.18.2`, Axios `^1.19.0`, Lucide React `^1.33.0`, Oxlint `^1.75.0`.
- **Backend / Database / Hosting:** `[CHƯA RÕ]` (chỉ xác nhận được URL API trên Vercel).

---

## 5. Cấu trúc thư mục LMS
- [LmsTab.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/LmsTab.tsx): Component gốc điều phối 6 sub-tab LMS, Ma trận giám sát 96 lớp (Admin), chế độ `isAdminAuditor`, chọn lớp học phần (`key={selectedClassId}`) và Chuông thông báo LMS.
- [lms.service.ts](file:///d:/WWW/PreSkool/src/services/lms.service.ts): Khai báo kiểu dữ liệu và 51 hàm gọi API `/v1/lms/...`.
- `src/page/dashboard/components/lms/`:
  - [LmsCourseSpace.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsCourseSpace.tsx): Đề cương (Syllabus), Tuần học, Học liệu & thanh tiến độ.
  - [LmsAssignments.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsAssignments.tsx): Bài tập, Đồ án nhóm, Nộp bài & Chấm điểm Rubric.
  - [LmsQuizzes.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsQuizzes.tsx): Đề thi Quiz, Ngân hàng câu hỏi, Thi online, Anti-cheat, Giám sát phòng thi & Xem lại đáp án.
  - [LmsDiscussions.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsDiscussions.tsx): Diễn đàn Hỏi đáp (Q&A), Vote/Ghim/Resolve & Lớp học ảo.
  - [LmsGradebook.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsGradebook.tsx): Sổ điểm quá trình, Cấu hình trọng số, Xếp loại chữ, Xuất CSV & Đồng bộ ERP.
  - [LmsCalendarAnnouncements.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsCalendarAnnouncements.tsx): To-do deadline cá nhân & Thông báo khóa học.
  - [LmsFeedback.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsFeedback.tsx): `LmsConfirmModal` và `LmsToast` / `useLmsToast` dùng chung in-page.

---

## 6. Yêu cầu & ràng buộc
- **Phạm vi:** Chỉ làm trong phạm vi **LMS** và các phần liên quan/ảnh hưởng trực tiếp tới LMS.
- **Trải nghiệm người dùng (UI/UX):**
  - Mọi thao tác xác nhận và thông báo phải nằm **trong trang (in-page)**, tuyệt đối **không** dùng `window.confirm` hoặc `alert` của trình duyệt (dùng `LmsConfirmModal` và `LmsToast`).
  - Mọi thao tác CRUD đều phải có thông báo phản hồi rõ ràng sau khi thực hiện.
  - Mọi modal in-page phải hỗ trợ phím **`Esc`** để đóng (`useEscapeKey`).
  - Mọi nút submit form phải có **trạng thái loading (spinner + chữ đang xử lý)** và **khóa chống spam click** (`LmsSubmitButton`).
- **Quy ước kỹ thuật:** Giữ `oxlint` **0 errors** và `npm run build` (`tsc -b && vite build`) **PASS** trước khi commit/push lên nhánh `HHieu`.
- **Giả định fallback Backend:** `[CHƯA RÕ]` (Chờ xác nhận: backend chưa ổn định nên các task tới luôn giữ fallback `localStorage`, đúng không?).
- **Deadline:** `[CHƯA RÕ]`

---

## 7. Cách chạy & kiểm tra
- **Cài đặt dependencies:** `npm install`
- **Chạy dev server:** `npm run dev` (nếu port `5173` bị Windows chặn bind `::1`, dùng `npm run dev -- --host 127.0.0.1 --port 4173`)
- **Kiểm tra lint:** `npm run lint` (chạy `oxlint`)
- **Kiểm tra type & build production:** `npm run build` (chạy `tsc -b && vite build`)
- **Xem bản build:** `npm run preview` (chạy `vite preview`)
- **Tài khoản mẫu test thủ công** (xác nhận từ [LoginForm.tsx](file:///d:/WWW/PreSkool/src/components/common/LoginForm.tsx#L121-L147)):
  - **Admin:** `admin` / `adminpassword123`
  - **Giảng viên (`TEACHER`):** `hung.nv` / `Teacher@123`
  - **Sinh viên (`STUDENT`):** `26107002` / `05092008`

---

## 8. Epic & Task cần làm tiếp (Phạm vi LMS)

### Epic 1: Hoàn thiện CRUD & Dữ liệu thật cho LMS

#### Task 1.1: Thêm Sửa Tuần học & Sửa Học liệu (`LmsCourseSpace.tsx`) — **Đã xong**
- **Mục tiêu:** Bổ sung thao tác Sửa cho Tuần học (Module) và Học liệu (Material) để đủ bộ CRUD trong không gian khóa học.
- **Chi tiết kỹ thuật:**
  - **API trong [lms.service.ts](file:///d:/WWW/PreSkool/src/services/lms.service.ts#L218-L236):**
    - `updateModule(moduleId: string, data: Partial<LmsModuleData>)` → gửi `PUT /v1/lms/modules/${moduleId}`, trả về `Promise<AxiosResponse<any>>`.
    - `updateMaterial(materialId: string, data: Partial<MaterialData>)` → gửi `PUT /v1/lms/materials/${materialId}`, trả về `Promise<AxiosResponse<any>>`.
  - **Cách xử lý lỗi / 404 (theo chuẩn đã làm ở `LmsAssignments.tsx` & `LmsQuizzes.tsx`):** Gọi API trước trong khối `try { await lmsService.update... } catch { // fallback }`, sau đó cập nhật state qua `updateModulesState(...)` (tự động đồng bộ `onUpdateModules` lên `LmsTab.tsx` và lưu vào `localStorage` key `lms_modules_${classId}`), đóng modal và gọi `showToast(...)`. **Task 1.1 phải làm theo cùng cách này.**
  - **Phân quyền hiển thị nút Sửa (theo [LmsCourseSpace.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsCourseSpace.tsx#L50-L52)):** `isTeacher = user?.role === 'TEACHER' && !isAdminAuditor`. Nút Sửa Tuần học & Học liệu **chỉ hiển thị với `isTeacher`**, ẩn hoàn toàn với `STUDENT` và `Admin Auditor` (`isAdminAuditor === true`).
- **Tiêu chí hoàn thành:**
  - [x] Nút Sửa chỉ hiện với `TEACHER`, ẩn với `STUDENT` và `Admin Auditor`
  - [x] Modal sửa điền sẵn dữ liệu cũ của Tuần học / Học liệu
  - [x] Lưu xong danh sách cập nhật ngay, không cần tải lại trang (đồng bộ `localStorage`)
  - [x] Có toast thành công / thất bại (dùng `LmsToast`)
  - [x] Dùng `LmsConfirmModal` / modal in-page, không dùng `window.confirm` hay `alert`
  - [x] `oxlint` 0 errors, `npm run build` PASS

#### Task 1.2: Nối danh sách Sinh viên thật theo lớp (`LmsGradebook.tsx` & `LmsAssignments.tsx`) — **Đã xong**
- **Mục tiêu:** Thay danh sách sinh viên mẫu cứng bằng danh sách sinh viên thật thuộc lớp học phần đang chọn khi API LMS chưa trả dữ liệu.
- **Chi tiết kỹ thuật:**
  - **Hàm lấy danh sách sinh viên theo lớp:** `academicService.getClasses(params?)` trong [academic.service.ts](file:///d:/WWW/PreSkool/src/services/academic.service.ts#L342-L351), gọi `GET /v1/academic/classes`, trả về `Promise<{ data: Class[] }>`. Trong interface `Class` (dòng 134–153), trường `students?: any[]` chứa danh sách sinh viên thuộc lớp đó.
  - **Vị trí danh sách SV demo cứng hiện tại cần thay thế:**
    - [LmsGradebook.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsGradebook.tsx#L57-L103): state `rawRoster` (5 SV mẫu `Nguyễn Văn An`, `Trần Thị Mai`, `Lê Hoàng Nam`, `Phạm Minh Đức`, `Đỗ Thảo Linh`).
    - [LmsAssignments.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/lms/LmsAssignments.tsx#L70-L90): state `groups` (2 nhóm mẫu `Nhóm Đồ Án 01`, `Nhóm Đồ Án 02` với 5 SV mẫu).
  - **Cách truyền dữ liệu từ [LmsTab.tsx](file:///d:/WWW/PreSkool/src/page/dashboard/components/LmsTab.tsx#L1025-L1048):** `LmsTab.tsx` đã giữ `classes: Class[]` từ `academicService.getClasses()`. Tìm `selectedClass = classes.find((c) => c.id === selectedClassId)` và truyền prop `classStudents={selectedClass?.students || []}` xuống `<LmsGradebook />` và `<LmsAssignments />`.
- **Tiêu chí hoàn thành:**
  - [x] Sổ điểm (`LmsGradebook`) và Chia nhóm (`LmsAssignments`) ưu tiên dữ liệu từ API LMS; nếu rỗng thì map từ `classStudents` thật của lớp đang chọn
  - [x] Khi lớp không có sinh viên (`classStudents.length === 0` và API rỗng): hiển thị empty state rõ ràng (`"Lớp học phần này chưa có sinh viên đăng ký"`), không hiện nhầm 5 SV mẫu của lớp khác, và vô hiệu hóa/ẩn nút không hợp lệ (như `Tự Động Chia Nhóm` hoặc xuất CSV rỗng)
  - [x] `oxlint` 0 errors, `npm run build` PASS

---

### Đã hoàn thành thêm (2026-12-02)
- **Kiểm toán P0 LMS & Guard `Dashboard.tsx`:** Xóa template giả `getInitialLmsDataForClass` và cache poisoning `localStorage`, lọc danh sách lớp theo vai trò (`ADMIN` / `TEACHER` / `STUDENT`), thay số liệu giả Admin Supervision bằng số liệu thật từ `classes`, đồng bộ `LmsQuizzes` với API thật + chống đếm trùng `visibilitychange`/`blur`, khóa chặt chế độ chỉ đọc `isAdminAuditor` trên mọi sub-tab, và thêm guard phân quyền `overview`/`teacher-overview` ở `Dashboard.tsx`.
- **Task 1.3 — Upload file thật (`POST /v1/lms/upload`, tối đa 25MB):** Bổ sung `lmsService.uploadFile(file)` & hỗ trợ `FormData` trong `lms.service.ts`; nối upload file trực tiếp lên server cho Học liệu (`LmsCourseSpace.tsx`) và Nộp bài tập (`LmsAssignments.tsx`).
- **Hiển thị lỗi API thật khi ghi dữ liệu:** Bỏ cơ chế nuốt lỗi `catch` ở `LmsAssignments`, `LmsCourseSpace`, `LmsGradebook` để hiển thị đúng thông báo từ BE (ví dụ quá hạn `cutOffDate`, chưa mở `openDate`).

---

## 9. Lộ trình
| Giai đoạn | Task | Mục tiêu |
|---|---|---|
| Giai đoạn 1 (Đã xong) | Gộp nhánh, Fix Hooks, CRUD Phần A & B, In-page Feedback, Task 1.1, Task 1.2 | Hoàn thiện khung LMS, Sửa Module/Material, dùng danh sách SV thật theo lớp, 0 lỗi lint/build |
| Giai đoạn 2 (Đang chốt) | P0 LMS Fixes, Task 1.3 Upload File thật & Test tích hợp BE `origin/main` (`a378dc1`) | FE đã đồng bộ API thật & Upload File; chờ BE bổ sung 4 route Sửa/Xóa Quiz & Question Bank lên `main` và chốt PR |

---

## 10. Câu hỏi còn mở (`[CHƯA RÕ]`)
- Khi deploy production trên Vercel serverless, Backend có chuyển lưu trữ upload từ đĩa `/uploads/lms/...` sang Cloud Storage (S3/Cloudinary/Supabase) hay chạy VPS riêng?
- Khi nào Backend (`origin/main`) bổ sung 4 route `PUT/DELETE` cho `question-bank` và `quizzes` (hoặc merge nhánh `feat/lms-crud-sync`)?
- Có cần triển khai tính năng kiểm tra đạo văn (Plagiarism) ở giai đoạn này không?
- Tiêu chí nghiệm thu cuối cùng trước khi merge nhánh `HHieu` vào `main`.
