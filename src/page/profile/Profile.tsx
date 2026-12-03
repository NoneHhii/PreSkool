import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { User, Lock, Save, CheckCircle, AlertCircle, ShieldCheck, GraduationCap, Briefcase } from 'lucide-react';
import { userService, type UserProfile, type UpdateProfileRequest } from '../../services/user.service';
import {
  ACADEMIC_DEGREE_LABELS,
  POSITION_LABELS,
  CONTRACT_TYPE_LABELS,
} from '../../utils/academicHelpers';
import { getApiErrorMessage } from '../../utils/apiError';
import DashboardLayout from '../../components/layout/DashboardLayout';
import PageHeader from '../../components/common/PageHeader';
import Button from '../../components/common/Button';
import Avatar from '../../components/ui/Avatar';

export default function Profile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');

  // Form states
  const [formData, setFormData] = useState<UpdateProfileRequest>({});
  const [passwordData, setPasswordData] = useState({ oldPassword: '', newPassword: '', confirmPassword: '' });

  // Status states
  const [isSaving, setIsSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    fetchProfile();
  }, []);

  const fetchProfile = async () => {
    try {
      const res = await userService.getMe();
      setProfile(res.data);
      if (res.data.profile) {
        setFormData({
          fullName: res.data.profile.fullName || '',
          phone: res.data.profile.phone || '',
          dateOfBirth: res.data.profile.dateOfBirth ? res.data.profile.dateOfBirth.substring(0, 10) : '',
          gender: res.data.profile.gender || 'MALE',
          address: res.data.profile.address || '',
          avatarUrl: res.data.profile.avatarUrl || '',
        });
      }
    } catch (error: any) {
      if (error.response?.status === 401) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/', { replace: true });
      }
      setMessage({ type: 'error', text: getApiErrorMessage(error, 'Không thể tải thông tin hồ sơ.') });
    }
  };

  const handleProfileChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPasswordData({ ...passwordData, [e.target.name]: e.target.value });
  };

  const submitProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);
    setMessage(null);
    try {
      const res = await userService.updateProfile(formData);
      setProfile(res.data);
      // Đồng bộ Header/Sidebar ngay sau khi lưu hồ sơ.
      try {
        const stored = JSON.parse(localStorage.getItem('user') || '{}');
        const merged = {
          ...stored,
          ...res.data,
          profile: { ...(stored?.profile || {}), ...(res.data?.profile || {}) },
        };
        localStorage.setItem('user', JSON.stringify(merged));
        window.dispatchEvent(new Event('preskool:user-updated'));
      } catch {
        // ignore storage sync errors
      }
      setMessage({ type: 'success', text: 'Cập nhật hồ sơ cá nhân thành công!' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Cập nhật thất bại.' });
    } finally {
      setIsSaving(false);
    }
  };

  const submitPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      setMessage({ type: 'error', text: 'Mật khẩu mới xác nhận không khớp!' });
      return;
    }

    setIsSaving(true);
    setMessage(null);
    try {
      await userService.changePassword({
        oldPassword: passwordData.oldPassword,
        newPassword: passwordData.newPassword,
      });
      setMessage({ type: 'success', text: 'Đổi mật khẩu thành công!' });
      setPasswordData({ oldPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'Không thể đổi mật khẩu.' });
    } finally {
      setIsSaving(false);
    }
  };

  if (!profile) {
    return (
      <DashboardLayout activeTab="profile" onSelectTab={(tab) => navigate(`/dashboard?tab=${tab}`)}>
        <div className="py-20 flex flex-col items-center justify-center gap-3">
          {message?.type === 'error' ? (
            <>
              <AlertCircle className="h-8 w-8 text-rose-500" />
              <p className="text-sm font-medium text-gray-700">{message.text}</p>
              <Button variant="outline" size="sm" onClick={fetchProfile}>
                Thử lại
              </Button>
            </>
          ) : (
            <>
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
              <p className="text-xs text-gray-500">Đang tải hồ sơ cá nhân...</p>
            </>
          )}
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout
      activeTab="profile"
      onSelectTab={(tab) => navigate(`/dashboard?tab=${tab}`)}
    >
      <div className="space-y-6">
        <PageHeader
          title="Hồ Sơ & Cài Đặt Tài Khoản"
          breadcrumbs={[
            { label: 'Dashboard', href: '/dashboard' },
            { label: 'Settings' },
            { label: 'My Profile' },
          ]}
          onRefresh={fetchProfile}
        />

        {message && (
          <div
            className={`p-4 rounded-xl flex items-center gap-3 border shadow-xs animate-in fade-in ${
              message.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {message.type === 'success' ? <CheckCircle className="h-5 w-5" /> : <AlertCircle className="h-5 w-5" />}
            <p className="text-xs font-medium">{message.text}</p>
          </div>
        )}

        <div className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-4">
            {/* Sidebar Navigation */}
            <div className="border-b md:border-b-0 md:border-r border-gray-100 bg-gray-50/50 p-6">
              <nav className="flex md:flex-col gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('profile')}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    activeTab === 'profile'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <User className="h-4 w-4" />
                  <span>Thông Tin Cá Nhân</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('security')}
                  className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    activeTab === 'security'
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-gray-600 hover:bg-gray-100'
                  }`}
                >
                  <Lock className="h-4 w-4" />
                  <span>Bảo Mật & Mật Khẩu</span>
                </button>
              </nav>
            </div>

            {/* Main Content Area */}
            <div className="md:col-span-3 p-6 sm:p-8">
              {activeTab === 'profile' && (
                <form onSubmit={submitProfile} className="space-y-6 animate-in fade-in">
                  <div className="flex items-center gap-5 pb-6 border-b border-gray-100">
                    <Avatar
                      src={formData.avatarUrl}
                      name={profile?.profile?.fullName || profile?.username}
                      size="xl"
                      status="online"
                    />
                    <div>
                      <h3 className="text-base font-bold text-gray-900">{profile?.profile?.fullName || profile?.username}</h3>
                      <p className="text-xs text-gray-500">{profile?.email}</p>
                      <span className="mt-1 inline-flex items-center gap-1 rounded bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                        <ShieldCheck className="h-3 w-3" />
                        {profile?.role}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Họ và Tên</label>
                      <input
                        type="text"
                        name="fullName"
                        value={formData.fullName || ''}
                        onChange={handleProfileChange}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                        placeholder="Nguyễn Văn A"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Số Điện Thoại</label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone || ''}
                        onChange={handleProfileChange}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                        placeholder="0912345678"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Ngày Sinh</label>
                      <input
                        type="date"
                        name="dateOfBirth"
                        value={formData.dateOfBirth || ''}
                        onChange={handleProfileChange}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Giới Tính</label>
                      <select
                        name="gender"
                        value={formData.gender || 'MALE'}
                        onChange={handleProfileChange}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      >
                        <option value="MALE">Nam</option>
                        <option value="FEMALE">Nữ</option>
                        <option value="OTHER">Khác</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 space-y-1.5">
                      <label className="text-xs font-semibold text-gray-700">Địa Chỉ</label>
                      <textarea
                        name="address"
                        value={formData.address || ''}
                        onChange={handleProfileChange}
                        rows={3}
                        className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none resize-none focus:border-blue-500 focus:bg-white"
                        placeholder="Số nhà, đường, quận/huyện, tỉnh/thành phố..."
                      />
                    </div>
                  </div>

                  {/* Read-only Academic & Professional Info */}
                  {(profile?.student || profile?.teacher) && (
                    <div className="pt-4 border-t border-gray-100 space-y-3">
                      <div className="flex items-center justify-between">
                        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-700 flex items-center gap-1.5">
                          {profile?.student ? (
                            <GraduationCap className="h-4 w-4 text-blue-600" />
                          ) : (
                            <Briefcase className="h-4 w-4 text-blue-600" />
                          )}
                          Thông Tin Học Vụ & Chuyên Môn
                        </h4>
                        <span className="text-[11px] text-gray-400">
                          Dữ liệu do Phòng Đào tạo / Nhân sự quản lý
                        </span>
                      </div>

                      {profile?.student && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 rounded-xl bg-slate-50/80 border border-slate-100 p-4 text-xs">
                          <div>
                            <span className="text-gray-400 block">Mã số sinh viên (MSSV)</span>
                            <span className="font-mono font-bold text-gray-900">
                              {profile.student.studentCode || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block">Ngành đào tạo</span>
                            <span className="font-semibold text-gray-900">
                              {profile.student.major
                                ? `${profile.student.major.name} (${profile.student.major.code})`
                                : 'Chưa gán ngành'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block">Lớp sinh hoạt</span>
                            <span className="font-semibold text-gray-900">
                              {profile.student.homeroomClass
                                ? `${profile.student.homeroomClass.code} — ${profile.student.homeroomClass.name}`
                                : 'Chưa xếp lớp'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block">Khóa đào tạo</span>
                            <span className="font-semibold text-gray-900">
                              {profile.student.cohort || '—'}
                            </span>
                          </div>
                          <div>
                            <span className="text-gray-400 block">Trạng thái học vụ</span>
                            <span
                              className={`inline-flex mt-0.5 rounded-full px-2 py-0.5 text-[11px] font-bold border ${
                                profile.student.status === 'ACTIVE' || profile.student.status === 'STUDYING'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : profile.student.status === 'SUSPENDED'
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : profile.student.status === 'DROPPED'
                                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                                  : 'bg-blue-50 text-blue-700 border-blue-200'
                              }`}
                            >
                              {profile.student.status === 'ACTIVE' || profile.student.status === 'STUDYING'
                                ? 'Đang theo học'
                                : profile.student.status === 'SUSPENDED'
                                ? 'Bảo lưu / Tạm nghỉ'
                                : profile.student.status === 'DROPPED'
                                ? 'Thôi học'
                                : profile.student.status === 'GRADUATED'
                                ? 'Đã tốt nghiệp'
                                : profile.student.status || 'Đang theo học'}
                            </span>
                          </div>
                          {profile.student.homeroomClass?.advisor && (
                            <div>
                              <span className="text-gray-400 block">Cố vấn học tập</span>
                              <span className="font-semibold text-gray-900">
                                {profile.student.homeroomClass.advisor.fullName || 'Cố vấn'}
                                {profile.student.homeroomClass.advisor.teacherCode
                                  ? ` (${profile.student.homeroomClass.advisor.teacherCode})`
                                  : ''}
                              </span>
                              {(profile.student.homeroomClass.advisor.email ||
                                profile.student.homeroomClass.advisor.phone) && (
                                <span className="block text-[11px] text-gray-500 mt-0.5">
                                  {[
                                    profile.student.homeroomClass.advisor.email,
                                    profile.student.homeroomClass.advisor.phone,
                                  ]
                                    .filter(Boolean)
                                    .join(' • ')}
                                </span>
                              )}
                            </div>
                          )}
                          {profile.student.enrollmentDate && (
                            <div>
                              <span className="text-gray-400 block">Ngày nhập học</span>
                              <span className="font-semibold text-gray-900">
                                {new Date(profile.student.enrollmentDate).toLocaleDateString('vi-VN')}
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {profile?.teacher && (
                        <div className="rounded-xl bg-slate-50/80 border border-slate-100 p-4 space-y-3 text-xs">
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <div>
                              <span className="text-gray-400 block">Mã giảng viên</span>
                              <span className="font-mono font-bold text-gray-900">
                                {profile.teacher.teacherCode || '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-gray-400 block">Khoa / Viện trực thuộc</span>
                              <span className="font-semibold text-gray-900">
                                {profile.teacher.faculty?.name || 'Chưa phân khoa'}
                              </span>
                            </div>
                            <div>
                              <span className="text-gray-400 block">Bộ môn</span>
                              <span className="font-semibold text-gray-900">
                                {typeof profile.teacher.department === 'object'
                                  ? profile.teacher.department?.name
                                  : profile.teacher.department || 'Chưa phân bộ môn'}
                              </span>
                            </div>
                            <div>
                              <span className="text-gray-400 block">Học hàm / Học vị</span>
                              <span className="font-semibold text-gray-900">
                                {(profile.teacher.academicDegree &&
                                  ACADEMIC_DEGREE_LABELS[profile.teacher.academicDegree]) ||
                                  profile.teacher.academicDegree ||
                                  '—'}
                              </span>
                            </div>
                            <div>
                              <span className="text-gray-400 block">Chức vụ</span>
                              <span className="font-semibold text-gray-900">
                                {(profile.teacher.position &&
                                  POSITION_LABELS[profile.teacher.position]) ||
                                  profile.teacher.position ||
                                  'Giảng viên'}
                              </span>
                            </div>
                            <div>
                              <span className="text-gray-400 block">Loại hợp đồng</span>
                              <span className="font-semibold text-gray-900">
                                {(profile.teacher.contractType &&
                                  CONTRACT_TYPE_LABELS[profile.teacher.contractType]) ||
                                  profile.teacher.contractType ||
                                  '—'}
                              </span>
                            </div>
                            <div className="sm:col-span-2 lg:col-span-3">
                              <span className="text-gray-400 block">Chuyên ngành / Hướng nghiên cứu</span>
                              <span className="font-semibold text-gray-900">
                                {profile.teacher.specialization || 'Chưa cập nhật'}
                              </span>
                            </div>
                          </div>

                          {Array.isArray(profile.teacher.qualifiedCourses) &&
                            profile.teacher.qualifiedCourses.length > 0 && (
                              <div className="pt-2 border-t border-slate-200/70">
                                <span className="text-gray-500 font-semibold block mb-1.5">
                                  Môn học đủ điều kiện giảng dạy ({profile.teacher.qualifiedCourses.length})
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {profile.teacher.qualifiedCourses.map((qc) => (
                                    <span
                                      key={qc.id}
                                      className="rounded-lg bg-white border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-gray-800"
                                    >
                                      <strong className="font-mono text-blue-600">{qc.course.code}</strong>{' '}
                                      — {qc.course.name} ({qc.course.credits} TC)
                                    </span>
                                  ))}
                                </div>
                              </div>
                            )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end pt-2">
                    <Button
                      type="submit"
                      disabled={isSaving}
                      isLoading={isSaving}
                      leftIcon={<Save className="h-4 w-4" />}
                    >
                      Lưu Thay Đổi
                    </Button>
                  </div>
                </form>
              )}

              {activeTab === 'security' && (
                <form onSubmit={submitPassword} className="space-y-4 max-w-md animate-in fade-in">
                  <div className="pb-3 border-b border-gray-100">
                    <h3 className="text-sm font-bold text-gray-900">Thay Đổi Mật Khẩu</h3>
                    <p className="text-xs text-gray-500 mt-0.5">Để bảo vệ tài khoản, vui lòng đặt mật khẩu có độ dài tối thiểu 6 ký tự.</p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Mật Khẩu Hiện Tại *</label>
                    <input
                      type="password"
                      name="oldPassword"
                      required
                      minLength={6}
                      value={passwordData.oldPassword}
                      onChange={handlePasswordChange}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      placeholder="••••••••"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Mật Khẩu Mới *</label>
                    <input
                      type="password"
                      name="newPassword"
                      required
                      minLength={6}
                      value={passwordData.newPassword}
                      onChange={handlePasswordChange}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      placeholder="••••••••"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-gray-700">Xác Nhận Mật Khẩu Mới *</label>
                    <input
                      type="password"
                      name="confirmPassword"
                      required
                      minLength={6}
                      value={passwordData.confirmPassword}
                      onChange={handlePasswordChange}
                      className="w-full rounded-lg border border-gray-200 bg-gray-50/50 px-3.5 py-2 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                      placeholder="••••••••"
                    />
                  </div>

                  <div className="pt-2">
                    <Button
                      type="submit"
                      disabled={isSaving}
                      isLoading={isSaving}
                      leftIcon={<Lock className="h-4 w-4" />}
                    >
                      Cập Nhật Mật Khẩu
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </div>
    </DashboardLayout>
  );
}
