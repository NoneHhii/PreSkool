import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  FileSpreadsheet,
  UploadCloud,
  CheckCircle,
  AlertCircle,
  FileCheck,
  Download,
} from 'lucide-react';
import { userService, type ImportResponse } from '../../services/user.service';
import DashboardLayout from '../../components/layout/DashboardLayout';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import AdminOverview from './components/AdminOverview';
import TeacherOverview from './components/TeacherOverview';
import StudentOverview from './components/StudentOverview';
import FacultiesTab from './components/FacultiesTab';
import TeachersTab from './components/TeachersTab';
import MajorsTab from './components/MajorsTab';
import HomeroomsTab from './components/HomeroomsTab';
import CurriculumsTab from './components/CurriculumsTab';
import CoursesTab from './components/CoursesTab';
import ClassesTab from './components/ClassesTab';
import DepartmentAssignmentTab from './components/DepartmentAssignmentTab';
import FacultyApprovalTab from './components/FacultyApprovalTab';
import ScheduleTab from './components/ScheduleTab';
import AttendanceTab from './components/AttendanceTab';
import StudentDirectoryTab from './components/StudentDirectoryTab';
import RegistrationTab from './components/RegistrationTab';
import ExaminationTab from './components/ExaminationTab';
import TuitionTab from './components/TuitionTab';
import AdvisorTab from './components/AdvisorTab';
import StudentAffairsTab from './components/StudentAffairsTab';
import LmsTab from './components/LmsTab';
import TeamsTab from './components/TeamsTab';
import { disconnectSocket, updateSocketAuthToken } from '../../services/socket';
import { clearAppStorage } from '../../services/api';

const TEACHER_IMPORT_COLUMNS = [
  { col: 'employeeCode', required: true, desc: 'Mã cán bộ / giảng viên (VD: GV202501)' },
  { col: 'fullName', required: true, desc: 'Họ và tên giảng viên' },
  { col: 'dateOfBirth', required: false, desc: 'Ngày sinh (YYYY-MM-DD hoặc DD/MM/YYYY)' },
  { col: 'email', required: true, desc: 'Email công vụ / đăng nhập' },
  { col: 'phone', required: false, desc: 'Số điện thoại liên hệ' },
  { col: 'facultyCode', required: true, desc: 'Mã Khoa trực thuộc (VD: FIT)' },
  { col: 'departmentCode', required: true, desc: 'Mã Bộ môn trực thuộc (VD: SE)' },
  { col: 'academicTitle', required: false, desc: 'BACHELOR | MASTER | PHD | ASSOC_PROF | PROFESSOR (hoặc tiếng Việt)' },
  { col: 'position', required: false, desc: 'LECTURER | HEAD_OF_DEPARTMENT | VICE_DEAN | DEAN (hoặc tiếng Việt)' },
  { col: 'contractType', required: false, desc: 'FULL_TIME | VISITING (hoặc Cơ hữu / Thỉnh giảng)' },
];

const STUDENT_IMPORT_COLUMNS = [
  { col: 'fullName', required: true, desc: 'Họ và tên tân sinh viên' },
  { col: 'email', required: true, desc: 'Email sinh viên' },
  { col: 'dateOfBirth', required: false, desc: 'Ngày sinh (YYYY-MM-DD)' },
  { col: 'phone', required: false, desc: 'Số điện thoại' },
  { col: 'majorCode', required: false, desc: 'Mã ngành học (VD: CNTT)' },
  { col: 'cohort', required: false, desc: 'Khóa nhập học (VD: 2026)' },
];

export default function Dashboard() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryTab = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState(queryTab || 'overview');
  const [user, setUser] = useState<any>(null);

  const [file, setFile] = useState<File | null>(null);
  const [importType, setImportType] = useState<'STUDENTS' | 'TEACHERS'>('STUDENTS');
  const [enrollmentYear, setEnrollmentYear] = useState<string>('');
  const [uploading, setUploading] = useState(false);
  const [importResult, setImportResult] = useState<ImportResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const getDefaultTabForRole = (role?: string) => {
    if (role === 'TEACHER') return 'teacher-overview';
    if (role === 'STUDENT') return 'student-overview';
    return 'overview';
  };

  const isTabAuthorizedForUser = (tab: string, u: any): boolean => {
    const role = u?.role;
    const pos = u?.teacher?.position || '';
    if (!role) return false;
    switch (tab) {
      case 'overview':
      case 'import':
      case 'faculties':
      case 'teachers':
      case 'majors':
      case 'homerooms':
      case 'courses':
        return role === 'ADMIN';
      case 'teacher-overview':
        return role === 'TEACHER';
      case 'student-overview':
        return role === 'STUDENT';
      case 'department-assignment':
        return role === 'TEACHER' && pos === 'HEAD_OF_DEPARTMENT';
      case 'faculty-approval':
        return role === 'TEACHER' && (pos === 'DEAN' || pos === 'VICE_DEAN');
      case 'students':
      case 'classes':
      case 'advisor':
        return role === 'ADMIN' || role === 'TEACHER';
      case 'registration':
      case 'finance':
        return role === 'ADMIN' || role === 'STUDENT';
      case 'curriculums':
      case 'schedule':
      case 'attendance':
      case 'examination':
      case 'affairs':
      case 'lms':
      case 'teams':
        return true;
      default:
        return false;
    }
  };

  useEffect(() => {
    const userStr = localStorage.getItem('user');
    const token = localStorage.getItem('token');
    if (!userStr || !token) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      navigate('/', { replace: true });
      return;
    }
    try {
      const parsedUser = JSON.parse(userStr);
      setUser(parsedUser);
      const fallbackTab = getDefaultTabForRole(parsedUser.role);
      const isUnauthorized = Boolean(queryTab && !isTabAuthorizedForUser(queryTab, parsedUser));

      if (!queryTab || isUnauthorized) {
        setActiveTab(fallbackTab);
        if (isUnauthorized) {
          navigate(`/dashboard?tab=${fallbackTab}`, { replace: true });
        }
      }

      // Sync latest profile including user.teacher?.position from backend
      userService
        .getMe()
        .then((res) => {
          if (res?.data) {
            const merged = { ...parsedUser, ...res.data };
            setUser(merged);
            localStorage.setItem('user', JSON.stringify(merged));
            window.dispatchEvent(new Event('preskool:user-updated'));
          }
        })
        .catch(() => {});
    } catch {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      navigate('/', { replace: true });
    }
  }, [navigate, queryTab]);

  useEffect(() => {
    if (queryTab) {
      if (user && !isTabAuthorizedForUser(queryTab, user)) {
        const fallbackTab = getDefaultTabForRole(user.role);
        setActiveTab(fallbackTab);
        navigate(`/dashboard?tab=${fallbackTab}`, { replace: true });
        return;
      }
      setActiveTab(queryTab);
    }
  }, [queryTab, user, navigate]);

  // Đồng bộ đa tab khi đăng xuất hoặc chuyển tài khoản
  useEffect(() => {
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key !== 'token' && e.key !== 'accessToken' && e.key !== 'user') return;

      if (e.newValue === null) {
        disconnectSocket();
        clearAppStorage();
        navigate('/', { replace: true });
        return;
      }

      if (e.newValue !== e.oldValue) {
        // Token refresh nền ở tab khác: chỉ cập nhật socket, không reload tab này.
        if ((e.key === 'token' || e.key === 'accessToken') && e.newValue) {
          updateSocketAuthToken(e.newValue);
          return;
        }
        if (e.key === 'user') {
          try {
            const oldUser = e.oldValue ? JSON.parse(e.oldValue) : null;
            const newUser = JSON.parse(e.newValue);
            if (oldUser?.id && newUser?.id && oldUser.id === newUser.id && oldUser.role === newUser.role) {
              return;
            }
          } catch {
            // fall through to reload
          }
        }
        disconnectSocket();
        window.location.reload();
      }
    };

    window.addEventListener('storage', handleStorageChange);
    return () => window.removeEventListener('storage', handleStorageChange);
  }, [navigate]);

  const handleSelectTab = (rawTab: string) => {
    const [tabPath, queryPart] = rawTab.split('?');
    const nextParams = new URLSearchParams(queryPart || '');
    nextParams.set('tab', tabPath);
    setActiveTab(tabPath);
    setSearchParams(nextParams, { replace: true });
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      setFile(e.target.files[0]);
      setImportResult(null);
      setErrorMsg(null);
    }
  };

  const handleDownloadSampleExcel = async () => {
    setErrorMsg(null);
    try {
      await userService.downloadTeachersTemplate();
    } catch (error: any) {
      setErrorMsg(
        error?.response?.data?.message || 'Không thể tải file Excel mẫu từ máy chủ.'
      );
    }
  };

  const handleImport = async () => {
    if (!file) return;

    setUploading(true);
    setImportResult(null);
    setErrorMsg(null);

    try {
      const response =
        importType === 'STUDENTS'
          ? await userService.importStudents(file, enrollmentYear || undefined)
          : await userService.importTeachers(file);

      setImportResult(response);
      setFile(null);
      setEnrollmentYear('');
      const fileInput = document.getElementById('excel-upload') as HTMLInputElement;
      if (fileInput) fileInput.value = '';
    } catch (error: any) {
      console.error('Import error:', error);
      setErrorMsg(error.response?.data?.message || 'Không thể import danh sách. Vui lòng kiểm tra lại file Excel.');
    } finally {
      setUploading(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gray-50">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-3 border-blue-600 border-t-transparent" />
          <p className="text-xs font-medium text-gray-500">Đang tải không gian làm việc...</p>
        </div>
      </div>
    );
  }

  const isAdmin = user.role === 'ADMIN';
  const isTeacher = user.role === 'TEACHER';
  const isStudent = user.role === 'STUDENT';
  const teacherPosition = user?.teacher?.position || '';
  const isHeadOfDepartment = isTeacher && teacherPosition === 'HEAD_OF_DEPARTMENT';
  const isDeanOrViceDean = isTeacher && (teacherPosition === 'DEAN' || teacherPosition === 'VICE_DEAN');

  return (
    <DashboardLayout activeTab={activeTab} onSelectTab={handleSelectTab}>
      {/* 1. Admin Overview Dashboard */}
      {activeTab === 'overview' && isAdmin && (
        <AdminOverview onNavigateTab={handleSelectTab} user={user} />
      )}

      {/* 2. Teacher Overview Dashboard */}
      {activeTab === 'teacher-overview' && isTeacher && (
        <TeacherOverview onNavigateTab={handleSelectTab} user={user} />
      )}

      {/* 2b. Student Overview Dashboard */}
      {activeTab === 'student-overview' && isStudent && (
        <StudentOverview onNavigateTab={handleSelectTab} user={user} />
      )}

      {/* 3. Import Users Tab */}
      {activeTab === 'import' && isAdmin && (
        <div className="space-y-6">
          <PageHeader
            title="Import Sinh Viên / Giảng Viên (Excel)"
            breadcrumbs={[
              { label: 'Dashboard', href: '/dashboard' },
              { label: 'Peoples' },
              { label: 'Import Users' },
            ]}
          />

          <div className="max-w-4xl rounded-xl border border-gray-100 bg-white p-6 shadow-xs space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-100 pb-5">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                  <FileSpreadsheet className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-gray-900">
                    Import Bằng File Excel ({importType === 'STUDENTS' ? 'Sinh Viên' : 'Giảng Viên'})
                  </h3>
                  <p className="text-xs text-gray-500">
                    {importType === 'STUDENTS'
                      ? 'Tải lên danh sách tân sinh viên. Hệ thống sẽ tự động tạo MSSV và mật khẩu mặc định.'
                      : 'Tải lên danh sách giảng viên kèm Khoa, Bộ môn, Học vị, Chức vụ và Loại hợp đồng.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {importType === 'TEACHERS' && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    leftIcon={<Download className="h-3.5 w-3.5 text-emerald-600" />}
                    onClick={handleDownloadSampleExcel}
                    className="border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                  >
                    Tải file Excel mẫu
                  </Button>
                )}

                {/* Toggle switch between Students and Teachers */}
                <div className="flex rounded-lg bg-gray-100 p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setImportType('STUDENTS');
                      setImportResult(null);
                      setErrorMsg(null);
                      setFile(null);
                      setEnrollmentYear('');
                      const input = document.getElementById('excel-upload') as HTMLInputElement | null;
                      if (input) input.value = '';
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      importType === 'STUDENTS'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Sinh Viên
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setImportType('TEACHERS');
                      setImportResult(null);
                      setErrorMsg(null);
                      setFile(null);
                      setEnrollmentYear('');
                      const input = document.getElementById('excel-upload') as HTMLInputElement | null;
                      if (input) input.value = '';
                    }}
                    className={`rounded-md px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                      importType === 'TEACHERS'
                        ? 'bg-white text-blue-600 shadow-xs'
                        : 'text-gray-600 hover:text-gray-900'
                    }`}
                  >
                    Giảng Viên
                  </button>
                </div>
              </div>
            </div>

            <div className="space-y-5">
              {errorMsg && (
                <div className="p-4 rounded-xl flex items-start gap-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                  <AlertCircle className="h-5 w-5 shrink-0" />
                  <p className="font-medium">{errorMsg}</p>
                </div>
              )}

              {importResult && (
                <div
                  className={`p-5 rounded-xl border ${
                    importResult.failed > 0
                      ? 'bg-amber-50 border-amber-200'
                      : 'bg-emerald-50 border-emerald-200'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    {importResult.failed > 0 ? (
                      <AlertCircle className="h-5 w-5 text-amber-600 shrink-0" />
                    ) : (
                      <CheckCircle className="h-5 w-5 text-emerald-600 shrink-0" />
                    )}
                    <div className="flex-1">
                      <h4
                        className={`text-sm font-bold ${
                          importResult.failed > 0 ? 'text-amber-900' : 'text-emerald-900'
                        }`}
                      >
                        {importResult.message}
                      </h4>

                      <div className="mt-3 grid grid-cols-3 gap-3 text-xs">
                        <div className="bg-white/80 p-2.5 rounded-lg text-center border border-gray-100">
                          <span className="block text-xl font-bold text-gray-800">{importResult.total}</span>
                          <span className="text-[10px] text-gray-500 uppercase tracking-wider font-semibold">Tổng Số</span>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg text-center border border-gray-100">
                          <span className="block text-xl font-bold text-emerald-600">{importResult.success}</span>
                          <span className="text-[10px] text-emerald-700 uppercase tracking-wider font-semibold">Thành Công</span>
                        </div>
                        <div className="bg-white/80 p-2.5 rounded-lg text-center border border-gray-100">
                          <span className="block text-xl font-bold text-rose-500">{importResult.failed}</span>
                          <span className="text-[10px] text-rose-700 uppercase tracking-wider font-semibold">Thất Bại</span>
                        </div>
                      </div>

                      {importResult.success > 0 &&
                        importResult.successRows &&
                        importResult.successRows.length > 0 && (
                          <div className="mt-4 rounded-lg bg-white p-3 border border-emerald-100 max-h-48 overflow-y-auto">
                            <p className="text-xs font-bold text-emerald-800 mb-2">
                              Tài khoản đã tạo thành công:
                            </p>
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-emerald-100 text-gray-500 font-semibold">
                                  <th className="py-1 px-2">Dòng</th>
                                  <th className="py-1 px-2">Email</th>
                                  <th className="py-1 px-2">{importType === 'TEACHERS' ? 'Mã GV' : 'MSSV'}</th>
                                  <th className="py-1 px-2">Mật khẩu mặc định</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-emerald-50">
                                {importResult.successRows.map((row: any, i: number) => (
                                  <tr key={i}>
                                    <td className="py-1 px-2">{row.row ?? i + 1}</td>
                                    <td className="py-1 px-2 font-medium text-gray-700">{row.email}</td>
                                    <td className="py-1 px-2 font-mono font-bold text-blue-600">
                                      {row.employeeCode || row.teacherCode || row.studentCode || '—'}
                                    </td>
                                    <td className="py-1 px-2 font-mono text-gray-600">{row.defaultPassword || '—'}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}

                      {importResult.failed > 0 &&
                        importResult.errors &&
                        importResult.errors.length > 0 && (
                          <div className="mt-4 rounded-lg bg-white p-3 border border-rose-100 max-h-48 overflow-y-auto">
                            <p className="text-xs font-bold text-rose-800 mb-2">
                              Chi tiết các dòng bị lỗi khi import:
                            </p>
                            <table className="w-full text-left text-xs">
                              <thead>
                                <tr className="border-b border-rose-100 text-gray-500 font-semibold">
                                  <th className="py-1 px-2">Dòng</th>
                                  <th className="py-1 px-2">Nội dung lỗi</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-rose-50">
                                {importResult.errors.map((err: any, i: number) => (
                                  <tr key={i}>
                                    <td className="py-1 px-2 font-mono font-semibold text-rose-600">
                                      {err.row ?? (err.index !== undefined ? err.index + 1 : i + 1)}
                                    </td>
                                    <td className="py-1 px-2 text-rose-700">
                                      {err.message || err.error || (typeof err === 'string' ? err : JSON.stringify(err))}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                    </div>
                  </div>
                </div>
              )}

              {importType === 'STUDENTS' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-gray-700">Năm Nhập Học (Tùy chọn)</label>
                  <input
                    type="number"
                    value={enrollmentYear}
                    onChange={(e) => setEnrollmentYear(e.target.value)}
                    placeholder="Ví dụ: 2026 (Dùng để sinh 2 chữ số đầu của MSSV)"
                    className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                  />
                </div>
              )}

              {/* Column Structure Guide Table */}
              <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-gray-800">
                    Hướng dẫn cấu trúc cột file Excel ({importType === 'TEACHERS' ? 'Giảng Viên' : 'Sinh Viên'})
                  </h4>
                  <span className="text-[11px] text-gray-500">
                    Endpoint: <code className="font-mono text-blue-700">{importType === 'TEACHERS' ? 'POST /api/users/import-teachers' : 'POST /api/users/import-students'}</code>
                  </span>
                </div>
                <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-[10px] uppercase text-gray-500 border-b border-gray-100">
                      <tr>
                        <th className="py-2 px-3">Tên Cột (Header)</th>
                        <th className="py-2 px-3">Bắt Buộc</th>
                        <th className="py-2 px-3">Mô Tả / Giá Trị Hợp Lệ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {(importType === 'TEACHERS' ? TEACHER_IMPORT_COLUMNS : STUDENT_IMPORT_COLUMNS).map((item) => (
                        <tr key={item.col}>
                          <td className="py-1.5 px-3 font-mono font-bold text-blue-700">{item.col}</td>
                          <td className="py-1.5 px-3">
                            {item.required ? (
                              <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700">
                                Bắt buộc
                              </span>
                            ) : (
                              <span className="text-[10px] text-gray-400">Tùy chọn</span>
                            )}
                          </td>
                          <td className="py-1.5 px-3 text-gray-600">{item.desc}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Upload Drag & Drop Area */}
              <label
                htmlFor="excel-upload"
                className={`flex flex-col items-center justify-center w-full h-40 border-2 border-dashed rounded-xl cursor-pointer transition ${
                  file ? 'border-blue-500 bg-blue-50/40' : 'border-gray-200 bg-gray-50/50 hover:bg-gray-50'
                }`}
              >
                <div className="flex flex-col items-center justify-center p-5 text-center">
                  <UploadCloud className={`h-10 w-10 mb-2 ${file ? 'text-blue-600' : 'text-gray-400'}`} />
                  {file ? (
                    <>
                      <p className="text-sm font-bold text-blue-700">{file.name}</p>
                      <p className="text-xs text-blue-500 mt-0.5">Sẵn sàng để tải lên và import</p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-semibold text-gray-700">
                        Nhấp để chọn file hoặc kéo thả file Excel vào đây
                      </p>
                      <p className="text-[11px] text-gray-400 mt-1">Chấp nhận file Excel (.xlsx, .xls)</p>
                    </>
                  )}
                </div>
                <input
                  id="excel-upload"
                  type="file"
                  accept=".xlsx, .xls"
                  className="hidden"
                  onChange={handleFileChange}
                />
              </label>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={handleImport}
                  disabled={!file || uploading}
                  isLoading={uploading}
                  leftIcon={<FileCheck className="h-4 w-4" />}
                >
                  Bắt Đầu Import Dữ Liệu
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 4. Peoples & Student Directory */}
      {activeTab === 'students' && (isAdmin || isTeacher) && <StudentDirectoryTab user={user} />}

      {/* 5. Academic & Leadership Modules */}
      {activeTab === 'faculties' && isAdmin && <FacultiesTab />}
      {activeTab === 'teachers' && isAdmin && <TeachersTab />}
      {activeTab === 'majors' && isAdmin && <MajorsTab />}
      {activeTab === 'homerooms' && isAdmin && <HomeroomsTab user={user} onNavigateTab={handleSelectTab} />}
      {activeTab === 'curriculums' && <CurriculumsTab user={user} />}
      {activeTab === 'courses' && isAdmin && <CoursesTab />}
      {activeTab === 'classes' && (isAdmin || isTeacher) && <ClassesTab user={user} onNavigateTab={handleSelectTab} />}
      {activeTab === 'department-assignment' && isHeadOfDepartment && <DepartmentAssignmentTab user={user} />}
      {activeTab === 'faculty-approval' && isDeanOrViceDean && <FacultyApprovalTab user={user} />}
      {activeTab === 'schedule' && <ScheduleTab user={user} onNavigateTab={handleSelectTab} />}
      {activeTab === 'attendance' && <AttendanceTab user={user} onNavigateTab={handleSelectTab} />}

      {/* 6. ERP Submodules */}
      {activeTab === 'registration' && (isAdmin || isStudent) && <RegistrationTab user={user} onNavigateTab={handleSelectTab} />}
      {activeTab === 'examination' && <ExaminationTab user={user} />}
      {activeTab === 'finance' && (isAdmin || isStudent) && <TuitionTab user={user} onNavigateTab={handleSelectTab} />}
      {activeTab === 'advisor' && (isAdmin || isTeacher) && <AdvisorTab user={user} />}
      {activeTab === 'affairs' && <StudentAffairsTab user={user} />}
      {activeTab === 'lms' && <LmsTab user={user} />}
      {activeTab === 'teams' && <TeamsTab user={user} />}
    </DashboardLayout>
  );
}
