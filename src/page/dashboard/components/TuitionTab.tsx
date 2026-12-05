import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  financeService,
  type TuitionConfigData,
  type PaymentData,
} from '../../../services/finance.service';
import { academicService, type Major } from '../../../services/academic.service';
import { studentService } from '../../../services/student.service';
import { getApiErrorMessage } from '../../../utils/apiError';
import { toLocalDateInputValue } from '../../../utils/date';
import { SearchableSelect } from '../../../components/common/SearchableSelect';
import {
  Banknote,
  Plus,
  CheckCircle,
  AlertCircle,
  X,
  CreditCard,
  Edit2,
  Trash2,
  FileText,
  Layers,
  Printer,
  RefreshCw,
  Award,
  Receipt,
} from 'lucide-react';

interface TuitionTabProps {
  user: any;
  onNavigateTab?: (tabId: string) => void;
}

export default function TuitionTab({ user }: TuitionTabProps) {
  const isAdmin = user?.role === 'ADMIN';
  const isTeacher = user?.role === 'TEACHER';
  const isStudent = user?.role === 'STUDENT';

  const [activeSubTab, setActiveSubTab] = useState<
    'invoices' | 'configs' | 'reconciliation' | 'exemptions'
  >('invoices');
  const [invoices, setInvoices] = useState<any[]>([]);
  const [configs, setConfigs] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [paymentStatusFilter, setPaymentStatusFilter] = useState<string>('PENDING');
  const [loadingPayments, setLoadingPayments] = useState(false);
  const [reconcilingId, setReconcilingId] = useState<string | null>(null);
  const [syncingInvoiceId, setSyncingInvoiceId] = useState<string | null>(null);
  const [receiptData, setReceiptData] = useState<any>(null);
  const [policyExemptions, setPolicyExemptions] = useState<any[]>([]);
  const [loadingExemptions, setLoadingExemptions] = useState(false);
  const [savingExemption, setSavingExemption] = useState(false);
  const [exemptionForm, setExemptionForm] = useState({
    policyCode: '',
    name: '',
    discountPercent: 10,
    description: '',
  });
  const [majors, setMajors] = useState<Major[]>([]);
  const [students, setStudents] = useState<any[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [loadingConfigs, setLoadingConfigs] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [cohortFilter, setCohortFilter] = useState('');
  const [majorFilter, setMajorFilter] = useState('');

  // Config Modal (Create / Edit)
  const [showConfigModal, setShowConfigModal] = useState(false);
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [configForm, setConfigForm] = useState<TuitionConfigData>({
    academicYear: '2026-2027',
    semester: 1,
    pricePerCredit: 850000,
    cohort: '',
    majorId: '',
  });
  const [savingConfig, setSavingConfig] = useState(false);

  // Generate Invoices Modal (Batch or Single)
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateMode, setGenerateMode] = useState<'BATCH' | 'SINGLE'>('BATCH');
  const [generateForm, setGenerateForm] = useState({
    studentId: '',
    academicYear: '2026-2027',
    semester: 1,
    dueDate: toLocalDateInputValue(new Date(Date.now() + 30 * 86400000)),
    cohort: '',
    majorId: '',
    extraFeeName: '',
    extraFeeAmount: 0,
  });
  const [generating, setGenerating] = useState(false);
  const [generateReport, setGenerateReport] = useState<any>(null);

  // Detail & Payment Modals
  const [detailInvoice, setDetailInvoice] = useState<any>(null);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [confirmPaymentTarget, setConfirmPaymentTarget] = useState<any | null>(null);
  const [selectedInvoice, setSelectedInvoice] = useState<any>(null);
  const [paymentForm, setPaymentForm] = useState<PaymentData>({
    invoiceId: '',
    amount: 0,
    paymentMethod: 'BANK_TRANSFER',
    transactionRef: '',
  });
  const [paying, setPaying] = useState(false);

  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchInvoices = useCallback(async () => {
    setLoadingInvoices(true);
    try {
      const res = await financeService.getInvoices({
        status: statusFilter || undefined,
        cohort: cohortFilter || undefined,
        majorId: majorFilter || undefined,
      });
      const raw = res?.data?.data ?? res?.data;
      setInvoices(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setInvoices([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách hóa đơn học phí.'),
      });
    } finally {
      setLoadingInvoices(false);
    }
  }, [statusFilter, cohortFilter, majorFilter]);

  const fetchConfigs = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingConfigs(true);
    try {
      const res = await financeService.getConfigs();
      const raw = res?.data?.data ?? res?.data;
      setConfigs(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setConfigs([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải cấu hình đơn giá tín chỉ.'),
      });
    } finally {
      setLoadingConfigs(false);
    }
  }, [isAdmin]);

  const fetchAdminLookups = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const [majorsRes, studentsRes] = await Promise.all([
        academicService.getMajors().catch(() => ({ data: [] })),
        studentService.getStudents({ limit: 500 }).catch(() => null),
      ]);
      setMajors(majorsRes?.data || []);
      const stPayload =
        studentsRes?.data?.data?.students ??
        studentsRes?.data?.students ??
        studentsRes?.data?.data ??
        studentsRes?.data;
      setStudents(Array.isArray(stPayload) ? stPayload : []);
    } catch {
      // ignore optional lookups
    }
  }, [isAdmin]);

  const fetchPayments = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingPayments(true);
    try {
      const res = await financeService.getPayments(
        paymentStatusFilter ? { status: paymentStatusFilter } : undefined
      );
      const raw = res?.data?.data ?? res?.data;
      setPayments(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setPayments([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải danh sách giao dịch đối soát.'),
      });
    } finally {
      setLoadingPayments(false);
    }
  }, [isAdmin, paymentStatusFilter]);

  const fetchPolicyExemptions = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingExemptions(true);
    try {
      const res = await financeService.getPolicyExemptions();
      const raw = res?.data?.data ?? res?.data;
      setPolicyExemptions(Array.isArray(raw) ? raw : []);
    } catch (err: any) {
      setPolicyExemptions([]);
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải chính sách miễn giảm học phí.'),
      });
    } finally {
      setLoadingExemptions(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (isTeacher) return;
    fetchInvoices();
  }, [isTeacher, fetchInvoices]);

  useEffect(() => {
    if (isTeacher || !isAdmin) return;
    fetchConfigs();
    fetchAdminLookups();
    fetchPolicyExemptions();
  }, [isTeacher, isAdmin, fetchConfigs, fetchAdminLookups, fetchPolicyExemptions]);

  useEffect(() => {
    if (!isAdmin || isTeacher) return;
    fetchPayments();
  }, [isAdmin, isTeacher, fetchPayments]);

  const handleSyncCredits = async (invoiceId: string) => {
    setSyncingInvoiceId(invoiceId);
    setMessage(null);
    try {
      const res = await financeService.syncInvoiceCredits(invoiceId);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã đồng bộ lại số tín chỉ và miễn giảm cho hóa đơn!',
      });
      await fetchInvoices();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể đồng bộ tín chỉ hóa đơn.'),
      });
    } finally {
      setSyncingInvoiceId(null);
    }
  };

  const handleConfirmPayment = async (paymentId: string) => {
    setReconcilingId(paymentId);
    setMessage(null);
    try {
      const res = await financeService.confirmPayment(paymentId);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã xác nhận giao dịch thanh toán và gạch nợ!',
      });
      await Promise.all([fetchPayments(), fetchInvoices()]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xác nhận giao dịch.'),
      });
    } finally {
      setReconcilingId(null);
    }
  };

  const handleRejectPayment = async (paymentId: string) => {
    const reason = window.prompt('Nhập lý do từ chối giao dịch thanh toán:');
    if (reason === null) return;
    setReconcilingId(paymentId);
    setMessage(null);
    try {
      const res = await financeService.rejectPayment(
        paymentId,
        reason.trim() || 'Không tìm thấy giao dịch đối soát hợp lệ'
      );
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã từ chối giao dịch thanh toán.',
      });
      await Promise.all([fetchPayments(), fetchInvoices()]);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể từ chối giao dịch.'),
      });
    } finally {
      setReconcilingId(null);
    }
  };

  const handleOpenReceipt = async (paymentId: string) => {
    setMessage(null);
    try {
      const res = await financeService.getPaymentReceipt(paymentId);
      const data = res?.data?.data ?? res?.data;
      setReceiptData(data || null);
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tải biên lai thanh toán.'),
      });
    }
  };

  const handleCreateExemption = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!exemptionForm.policyCode.trim() || !exemptionForm.name.trim()) return;
    setSavingExemption(true);
    setMessage(null);
    try {
      const res = await financeService.createPolicyExemption({
        policyCode: exemptionForm.policyCode.trim().toUpperCase(),
        name: exemptionForm.name.trim(),
        discountPercent: Number(exemptionForm.discountPercent),
        description: exemptionForm.description.trim() || undefined,
      });
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã thêm chính sách miễn giảm học phí!',
      });
      setExemptionForm({ policyCode: '', name: '', discountPercent: 10, description: '' });
      await fetchPolicyExemptions();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể tạo chính sách miễn giảm.'),
      });
    } finally {
      setSavingExemption(false);
    }
  };

  const handleDeleteExemption = async (id: string) => {
    if (!window.confirm('Xác nhận xóa chính sách miễn giảm này?')) return;
    setMessage(null);
    try {
      await financeService.deletePolicyExemption(id);
      setMessage({ type: 'success', text: 'Đã xóa chính sách miễn giảm học phí.' });
      await fetchPolicyExemptions();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa chính sách miễn giảm.'),
      });
    }
  };

  const studentInvoiceSummary = useMemo(() => {
    let totalTuition = 0;
    let totalExtraFees = 0;
    let totalPaid = 0;
    let totalDebt = 0;
    let totalCredits = 0;

    invoices.forEach((inv) => {
      const extraSum = Array.isArray(inv.extraFees)
        ? inv.extraFees.reduce((s: number, f: any) => s + Number(f.amount || 0), 0)
        : 0;
      const totalAmt = Number(inv.totalAmount || 0);
      const paidAmt = Number(inv.paidAmount || 0);
      const remAmt =
        inv.remainingAmount !== undefined && inv.remainingAmount !== null
          ? Number(inv.remainingAmount)
          : Math.max(0, totalAmt - paidAmt);

      totalExtraFees += extraSum;
      totalTuition += Math.max(0, totalAmt - extraSum);
      totalPaid += paidAmt;
      totalDebt += remAmt;
      totalCredits += Number(inv.totalCredits || 0);
    });

    return { totalTuition, totalExtraFees, totalPaid, totalDebt, totalCredits };
  }, [invoices]);

  if (isTeacher) {
    return (
      <div className="bg-white p-8 rounded-2xl border border-gray-100 shadow-sm text-center max-w-xl mx-auto my-12">
        <div className="w-16 h-16 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center mx-auto mb-4">
          <Banknote className="w-8 h-8" />
        </div>
        <h3 className="text-xl font-bold text-gray-900 mb-2">Phân Hệ Học Phí & Tài Chính</h3>
        <p className="text-gray-500 text-sm">
          Phân hệ này không áp dụng cho Giảng viên. Vui lòng chuyển sang phân hệ{' '}
          <strong className="text-gray-700">Lịch Giảng Dạy (Schedule)</strong> hoặc{' '}
          <strong className="text-gray-700">Điểm Danh & Lớp Học Phần</strong>.
        </p>
      </div>
    );
  }

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(
      Number(amount || 0)
    );
  };

  const openCreateConfig = () => {
    setEditingConfigId(null);
    setConfigForm({
      academicYear: '2026-2027',
      semester: 1,
      pricePerCredit: 850000,
      cohort: '',
      majorId: '',
    });
    setShowConfigModal(true);
  };

  const openEditConfig = (cfg: any) => {
    setEditingConfigId(cfg.id);
    setConfigForm({
      academicYear: cfg.academicYear,
      semester: cfg.semester,
      pricePerCredit: cfg.pricePerCredit,
      cohort: cfg.cohort || '',
      majorId: cfg.majorId || '',
    });
    setShowConfigModal(true);
  };

  const handleConfigSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setMessage(null);
    const payload: TuitionConfigData = {
      academicYear: configForm.academicYear.trim(),
      semester: Number(configForm.semester),
      pricePerCredit: Number(configForm.pricePerCredit),
      cohort: configForm.cohort?.trim() || undefined,
      majorId: configForm.majorId || undefined,
    };

    try {
      if (editingConfigId) {
        const res = await financeService.updateConfig(editingConfigId, payload);
        setMessage({
          type: 'success',
          text: res?.data?.message || 'Đã cập nhật cấu hình đơn giá tín chỉ!',
        });
      } else {
        const res = await financeService.createConfig(payload);
        setMessage({
          type: 'success',
          text: res?.data?.message || 'Tạo cấu hình đơn giá học phí thành công!',
        });
      }
      setShowConfigModal(false);
      await fetchConfigs();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể lưu cấu hình đơn giá học phí.'),
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDeleteConfig = async (id: string) => {
    if (!window.confirm('Xóa cấu hình đơn giá tín chỉ này?')) return;
    setMessage(null);
    try {
      const res = await financeService.deleteConfig(id);
      setMessage({
        type: 'success',
        text: res?.data?.message || 'Đã xóa cấu hình học phí!',
      });
      await fetchConfigs();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xóa cấu hình đang được sử dụng.'),
      });
    }
  };

  const handleGenerateInvoices = async (e: React.FormEvent) => {
    e.preventDefault();
    setGenerating(true);
    setMessage(null);
    setGenerateReport(null);

    const extraFees =
      generateForm.extraFeeName.trim() && Number(generateForm.extraFeeAmount) > 0
        ? [{ name: generateForm.extraFeeName.trim(), amount: Number(generateForm.extraFeeAmount) }]
        : undefined;

    try {
      if (generateMode === 'BATCH') {
        const res = await financeService.generateInvoicesBatch({
          academicYear: generateForm.academicYear,
          semester: Number(generateForm.semester),
          dueDate: generateForm.dueDate,
          cohort: generateForm.cohort.trim() || undefined,
          majorId: generateForm.majorId || undefined,
          extraFees,
        });
        setGenerateReport(res?.data?.data ?? res?.data);
        setMessage({
          type: 'success',
          text: res?.data?.message || 'Đã phát hành hóa đơn hàng loạt thành công!',
        });
      } else {
        if (!generateForm.studentId) {
          setMessage({ type: 'error', text: 'Vui lòng chọn sinh viên.' });
          setGenerating(false);
          return;
        }
        const res = await financeService.generateInvoice({
          studentId: generateForm.studentId,
          academicYear: generateForm.academicYear,
          semester: Number(generateForm.semester),
          dueDate: generateForm.dueDate,
          extraFees,
        });
        setMessage({
          type: 'success',
          text: res?.data?.message || 'Đã phát hành hóa đơn cho sinh viên!',
        });
        setShowGenerateModal(false);
      }
      await fetchInvoices();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể phát hành hóa đơn học phí.'),
      });
    } finally {
      setGenerating(false);
    }
  };

  const openPaymentModal = (inv: any) => {
    const remaining =
      inv.remainingAmount ?? Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0));
    setSelectedInvoice(inv);
    setPaymentForm({
      invoiceId: inv.id,
      amount: remaining,
      paymentMethod: 'BANK_TRANSFER',
      transactionRef: '',
    });
    setShowPaymentModal(true);
  };

  const handlePaymentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) return;
    const remaining =
      selectedInvoice.remainingAmount ??
      Math.max(0, Number(selectedInvoice.totalAmount || 0) - Number(selectedInvoice.paidAmount || 0));
    const amount = Number(paymentForm.amount);

    if (!Number.isFinite(amount) || amount <= 0 || amount > remaining) {
      setMessage({
        type: 'error',
        text: `Số tiền thanh toán phải lớn hơn 0 và không vượt quá công nợ còn lại (${formatCurrency(remaining)}).`,
      });
      return;
    }

    if (isStudent && paymentForm.paymentMethod === 'CASH') {
      setMessage({
        type: 'error',
        text: 'Sinh viên không thể tự xác nhận thanh toán tiền mặt. Vui lòng chọn phương thức chuyển khoản / ví điện tử.',
      });
      return;
    }

    setPaying(true);
    setMessage(null);
    try {
      const res = isStudent
        ? await financeService.submitStudentPaymentIntent({
            invoiceId: paymentForm.invoiceId,
            amount,
            paymentMethod: paymentForm.paymentMethod as 'BANK_TRANSFER' | 'MOMO' | 'VNPAY',
            transactionRef: paymentForm.transactionRef?.trim() || undefined,
          })
        : await financeService.processPayment({
            ...paymentForm,
            amount,
            transactionRef: paymentForm.transactionRef?.trim() || undefined,
          });
      setMessage({
        type: 'success',
        text:
          res?.data?.message ||
          (isStudent
            ? `Đã gửi yêu cầu thanh toán chờ đối soát tài chính cho phiếu #${selectedInvoice.invoiceNumber || selectedInvoice.id}!`
            : `Gạch nợ thành công cho phiếu #${selectedInvoice.invoiceNumber || selectedInvoice.id}!`),
      });
      setShowPaymentModal(false);
      await fetchInvoices();
    } catch (err: any) {
      setMessage({
        type: 'error',
        text: getApiErrorMessage(err, 'Không thể xử lý thanh toán học phí.'),
      });
    } finally {
      setPaying(false);
    }
  };

  const renderStatusBadge = (status: string) => {
    switch (status) {
      case 'PAID':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800">Đã Thanh Toán</span>;
      case 'PARTIAL':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-blue-100 text-blue-800">Đóng Một Phần</span>;
      case 'OVERDUE':
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-100 text-rose-800">Quá Hạn</span>;
      default:
        return <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-100 text-amber-800">Chưa Thanh Toán</span>;
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white p-6 rounded-2xl border border-gray-100 shadow-sm">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-bold text-gray-900">Phân Hệ Tài Chính & Học Phí (Finance & Tuition)</h2>
            <span className="text-xs bg-gray-100 text-gray-700 px-2.5 py-0.5 rounded-full font-medium">
              {isAdmin ? 'Quyền: Quản Trị Tài Chính' : 'Quyền: Sinh Viên'}
            </span>
          </div>
          <p className="text-sm text-gray-500 mt-1">
            Học phí được tính theo công thức: Tổng tín chỉ đã đăng ký × Đơn giá tín chỉ theo Khóa / Ngành.
          </p>
        </div>

        {isAdmin && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setGenerateReport(null);
                setShowGenerateModal(true);
              }}
              className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-semibold transition shadow-sm cursor-pointer"
            >
              <Layers className="w-4 h-4" /> Phát Hành Hóa Đơn
            </button>
            <button
              onClick={openCreateConfig}
              className="flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-xl text-xs font-semibold transition shadow-sm cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Cấu Hình Đơn Giá
            </button>
          </div>
        )}
      </div>

      {message && (
        <div
          className={`p-4 rounded-xl flex items-center justify-between gap-3 text-sm ${
            message.type === 'success'
              ? 'bg-green-50 text-green-800 border border-green-200'
              : 'bg-red-50 text-red-800 border border-red-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {message.type === 'success' ? (
              <CheckCircle className="w-5 h-5 text-green-600 shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-600 shrink-0" />
            )}
            <span>{message.text}</span>
          </div>
          <button onClick={() => setMessage(null)} className="text-gray-400 hover:text-gray-600 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <button
          onClick={() => setActiveSubTab('invoices')}
          className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
            activeSubTab === 'invoices'
              ? 'bg-blue-600 text-white shadow-sm'
              : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
          }`}
        >
          {isStudent ? 'Hóa Đơn Học Phí Cá Nhân' : `Phiếu Báo Học Phí (${invoices.length})`}
        </button>

        {isAdmin && (
          <>
            <button
              onClick={() => setActiveSubTab('reconciliation')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === 'reconciliation'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              <span>Đối Soát & Biên Lai</span>
              {payments.filter((p) => p.status === 'PENDING').length > 0 && (
                <span className="rounded-full bg-rose-500 text-white text-[10px] px-1.5 py-0.5 font-bold">
                  {payments.filter((p) => p.status === 'PENDING').length}
                </span>
              )}
            </button>

            <button
              onClick={() => setActiveSubTab('exemptions')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'exemptions'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Miễn Giảm Học Phí ({policyExemptions.length})
            </button>

            <button
              onClick={() => setActiveSubTab('configs')}
              className={`px-4 py-2 rounded-xl text-sm font-semibold transition cursor-pointer ${
                activeSubTab === 'configs'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'bg-white text-gray-600 hover:bg-gray-50 border border-gray-200'
              }`}
            >
              Cấu Hình Đơn Giá Tín Chỉ ({configs.length})
            </button>
          </>
        )}
      </div>

      {/* Invoices View */}
      {activeSubTab === 'invoices' && (
        <div className="space-y-4">
          {isAdmin && (
            <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs flex flex-wrap gap-3 items-center">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-1.5 text-xs bg-white"
              >
                <option value="">Tất cả trạng thái</option>
                <option value="UNPAID">Chưa thanh toán</option>
                <option value="PARTIAL">Đóng một phần</option>
                <option value="OVERDUE">Quá hạn</option>
                <option value="PAID">Đã thanh toán</option>
              </select>
              <input
                type="text"
                placeholder="Lọc theo Khóa (K18...)"
                value={cohortFilter}
                onChange={(e) => setCohortFilter(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-1.5 text-xs w-40"
              />
              <select
                value={majorFilter}
                onChange={(e) => setMajorFilter(e.target.value)}
                className="border border-gray-200 rounded-xl px-3 py-1.5 text-xs bg-white"
              >
                <option value="">Tất cả ngành</option>
                {majors.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} - {m.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isStudent ? (
            <div className="space-y-4">
              {loadingInvoices ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-sm text-gray-500">
                  Đang tải công nợ học phí...
                </div>
              ) : invoices.length === 0 ? (
                <div className="bg-white rounded-2xl border border-gray-100 p-10 text-center text-sm text-gray-400">
                  Chưa có hóa đơn học phí nào được phát hành.
                </div>
              ) : (
                <>
                  {invoices.map((inv) => {
                    const remaining =
                      inv.remainingAmount ??
                      Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0));
                    const items: any[] = Array.isArray(inv.items) ? inv.items : [];
                    const extraFees: any[] = Array.isArray(inv.extraFees) ? inv.extraFees : [];

                    return (
                      <div
                        key={inv.id}
                        className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden"
                      >
                        <div className="bg-sky-50 border-b border-sky-100 px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 flex-wrap">
                            <span className="text-xs font-bold text-sky-900">
                              Đợt: HK{inv.semester} ({inv.academicYear})
                            </span>
                            <span className="font-mono text-xs text-gray-500">
                              Phiếu #{inv.invoiceNumber || inv.id.slice(0, 8)}
                            </span>
                              {inv.status !== 'PAID' && remaining > 0 && (
                                <span className="text-rose-600 font-semibold">
                                  Còn nợ: {formatCurrency(remaining)}
                                </span>
                              )}
                              {Number(inv.discountAmount || 0) > 0 && (
                                <span className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-semibold">
                                  Miễn giảm: -{formatCurrency(inv.discountAmount)}
                                  {inv.discountReason ? ` (${inv.discountReason})` : ''}
                                </span>
                              )}
                              {Number(inv.creditBalance || 0) > 0 && (
                                <span className="text-sky-700 bg-sky-100 border border-sky-200 px-2 py-0.5 rounded text-[11px] font-semibold">
                                  Số dư hoàn trả / Bảo lưu: {formatCurrency(inv.creditBalance)}
                                </span>
                              )}
                            </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setDetailInvoice(inv)}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5" /> Chi tiết
                            </button>
                            {inv.status !== 'PAID' && remaining > 0 && (
                              <button
                                onClick={() => openPaymentModal(inv)}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs flex items-center gap-1 cursor-pointer"
                              >
                                <CreditCard className="w-3.5 h-3.5" /> Thanh Toán
                              </button>
                            )}
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left border-collapse text-xs">
                            <thead>
                              <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                                <th className="py-2.5 px-3 text-center w-12">STT</th>
                                <th className="py-2.5 px-3">Mã Lớp HP</th>
                                <th className="py-2.5 px-3">Nội Dung Thu (Môn Học / Khoản Thu)</th>
                                <th className="py-2.5 px-3 text-center">Số TC</th>
                                <th className="py-2.5 px-3 text-right">Đơn Giá</th>
                                <th className="py-2.5 px-3 text-right">Mức Phí (VNĐ)</th>
                                <th className="py-2.5 px-3 text-center">Trạng Thái</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {items.length > 0 ? (
                                items.map((it: any, idx: number) => (
                                  <tr key={idx} className="hover:bg-gray-50/50">
                                    <td className="py-2.5 px-3 text-center text-gray-500">{idx + 1}</td>
                                    <td className="py-2.5 px-3 font-mono font-semibold text-blue-600">
                                      {it.classCode || '—'}
                                    </td>
                                    <td className="py-2.5 px-3 font-medium text-gray-900">
                                      {it.courseName || 'Học phần đăng ký'}
                                    </td>
                                    <td className="py-2.5 px-3 text-center font-semibold">{it.credits ?? 0}</td>
                                    <td className="py-2.5 px-3 text-right text-gray-500">
                                      {formatCurrency(inv.pricePerCredit)}
                                    </td>
                                    <td className="py-2.5 px-3 text-right font-semibold text-gray-900">
                                      {formatCurrency(it.subtotal)}
                                    </td>
                                    <td className="py-2.5 px-3 text-center text-gray-600">
                                      {inv.status === 'PAID' ? 'Đã nộp' : 'Học phí tín chỉ'}
                                    </td>
                                  </tr>
                                ))
                              ) : (
                                <tr>
                                  <td className="py-2.5 px-3 text-center text-gray-500">1</td>
                                  <td className="py-2.5 px-3 font-mono text-gray-500">
                                    HK{inv.semester}
                                  </td>
                                  <td className="py-2.5 px-3 font-medium text-gray-900">
                                    Học phí tín chỉ học kỳ {inv.semester} ({inv.academicYear})
                                  </td>
                                  <td className="py-2.5 px-3 text-center font-semibold">{inv.totalCredits}</td>
                                  <td className="py-2.5 px-3 text-right text-gray-500">
                                    {formatCurrency(inv.pricePerCredit)}
                                  </td>
                                  <td className="py-2.5 px-3 text-right font-semibold text-gray-900">
                                    {formatCurrency(inv.totalAmount)}
                                  </td>
                                  <td className="py-2.5 px-3 text-center">{renderStatusBadge(inv.status)}</td>
                                </tr>
                              )}

                              {extraFees.map((f: any, idx: number) => (
                                <tr key={`extra-${idx}`} className="bg-amber-50/30 hover:bg-amber-50/50">
                                  <td className="py-2.5 px-3 text-center text-gray-500">
                                    {(items.length || 1) + idx + 1}
                                  </td>
                                  <td className="py-2.5 px-3 font-mono text-amber-700">PHU_THU</td>
                                  <td className="py-2.5 px-3 font-medium text-gray-900">{f.name}</td>
                                  <td className="py-2.5 px-3 text-center">—</td>
                                  <td className="py-2.5 px-3 text-right">—</td>
                                  <td className="py-2.5 px-3 text-right font-semibold text-gray-900">
                                    {formatCurrency(f.amount)}
                                  </td>
                                  <td className="py-2.5 px-3 text-center text-amber-700">Khoản thu khác</td>
                                </tr>
                              ))}
                            </tbody>
                            <tfoot>
                              <tr className="bg-gray-50 border-t border-gray-200 font-bold text-gray-900">
                                <td colSpan={3} className="py-2.5 px-3 text-right">
                                  Tổng kết đợt HK{inv.semester}:
                                </td>
                                <td className="py-2.5 px-3 text-center text-blue-700">
                                  {inv.totalCredits} TC
                                </td>
                                <td className="py-2.5 px-3 text-right text-gray-500">
                                  Đã nộp: {formatCurrency(inv.paidAmount || 0)}
                                </td>
                                <td className="py-2.5 px-3 text-right text-gray-900">
                                  {formatCurrency(inv.totalAmount)}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  {remaining > 0 ? (
                                    <span className="text-rose-600">Nợ: {formatCurrency(remaining)}</span>
                                  ) : (
                                    <span className="text-emerald-600">Hoàn tất</span>
                                  )}
                                </td>
                              </tr>
                            </tfoot>
                          </table>
                        </div>
                      </div>
                    );
                  })}

                  {/* Bottom Grand Summary Bar */}
                  <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div>
                      <span className="text-gray-500">Tổng học phí: </span>
                      <strong className="text-sm font-extrabold text-gray-900">
                        {formatCurrency(studentInvoiceSummary.totalTuition)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Tổng khoản thu khác: </span>
                      <strong className="text-sm font-extrabold text-amber-700">
                        {formatCurrency(studentInvoiceSummary.totalExtraFees)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Tổng đã nộp: </span>
                      <strong className="text-sm font-extrabold text-emerald-700">
                        {formatCurrency(studentInvoiceSummary.totalPaid)}
                      </strong>
                    </div>
                    <div>
                      <span className="text-gray-500">Tổng công nợ học phí: </span>
                      <strong
                        className={`text-sm font-extrabold ${
                          studentInvoiceSummary.totalDebt > 0 ? 'text-rose-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(studentInvoiceSummary.totalDebt)}{' '}
                        {studentInvoiceSummary.totalDebt > 0 ? '(Còn nợ)' : '(Đã đủ)'}
                      </strong>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
              {loadingInvoices ? (
                <div className="p-10 text-center text-sm text-gray-500">Đang tải danh sách hóa đơn...</div>
              ) : invoices.length === 0 ? (
                <div className="p-10 text-center text-sm text-gray-400">
                  Chưa có hóa đơn học phí nào được phát hành.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-sm">
                    <thead>
                      <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold">
                        <th className="py-3.5 px-4">Số Phiếu / Kỳ</th>
                        <th className="py-3.5 px-4">Sinh Viên</th>
                        <th className="py-3.5 px-4">Tín Chỉ</th>
                        <th className="py-3.5 px-4">Đơn Giá / TC</th>
                        <th className="py-3.5 px-4">Tổng / Còn Nợ</th>
                        <th className="py-3.5 px-4">Trạng Thái</th>
                        <th className="py-3.5 px-4 text-right">Thao Tác</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {invoices.map((inv) => {
                        const remaining =
                          inv.remainingAmount ??
                          Math.max(0, Number(inv.totalAmount || 0) - Number(inv.paidAmount || 0));
                        const stName =
                          inv.student?.user?.profile?.fullName || inv.studentName || 'Sinh viên';
                        const stCode = inv.student?.studentCode || inv.studentCode || '—';
                        const stCohort = inv.student?.cohort || inv.cohort || '';

                        return (
                          <tr key={inv.id} className="hover:bg-gray-50/50 transition">
                            <td className="py-3.5 px-4">
                              <div className="font-mono font-bold text-gray-900">
                                {inv.invoiceNumber || inv.id.slice(0, 8)}
                              </div>
                              <div className="text-xs text-gray-400">
                                HK{inv.semester} ({inv.academicYear})
                              </div>
                            </td>
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-gray-900">{stName}</div>
                              <div className="text-xs text-gray-400 font-mono">
                                {stCode} {stCohort ? `(${stCohort})` : ''}
                              </div>
                            </td>
                            <td className="py-3.5 px-4 font-bold text-blue-600">{inv.totalCredits} TC</td>
                            <td className="py-3.5 px-4 text-gray-600">{formatCurrency(inv.pricePerCredit)}</td>
                            <td className="py-3.5 px-4">
                              <div className="font-extrabold text-gray-900">{formatCurrency(inv.totalAmount)}</div>
                              {remaining > 0 && (
                                <div className="text-xs text-rose-600 font-semibold">
                                  Còn lại: {formatCurrency(remaining)}
                                </div>
                              )}
                              {Number(inv.discountAmount || 0) > 0 && (
                                <div className="text-[11px] text-emerald-700">
                                  Miễn giảm: -{formatCurrency(inv.discountAmount)}
                                  {inv.discountReason ? ` (${inv.discountReason})` : ''}
                                </div>
                              )}
                              {Number(inv.creditBalance || 0) > 0 && (
                                <div className="text-[11px] text-sky-700 font-medium">
                                  Bảo lưu/Dư: {formatCurrency(inv.creditBalance)}
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4">{renderStatusBadge(inv.status)}</td>
                            <td className="py-3.5 px-4 text-right">
                              <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                <button
                                  type="button"
                                  onClick={() => setDetailInvoice(inv)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-gray-200 px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" /> Chi tiết
                                </button>
                                {(inv.status === 'UNPAID' || inv.status === 'PARTIAL') && (
                                  <button
                                    type="button"
                                    disabled={syncingInvoiceId === inv.id}
                                    onClick={() => handleSyncCredits(inv.id)}
                                    title="Tính lại học phí theo tín chỉ thực tế & chính sách miễn giảm"
                                    className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:opacity-50 cursor-pointer"
                                  >
                                    <RefreshCw
                                      className={`w-3.5 h-3.5 ${syncingInvoiceId === inv.id ? 'animate-spin' : ''}`}
                                    />{' '}
                                    Đồng Bộ TC
                                  </button>
                                )}
                                {inv.status !== 'PAID' && remaining > 0 && (
                                  <button
                                    onClick={() => openPaymentModal(inv)}
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold transition shadow-xs flex items-center gap-1 cursor-pointer"
                                  >
                                    <CreditCard className="w-3.5 h-3.5" /> Gạch Nợ
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Configs View */}
      {activeSubTab === 'configs' && isAdmin && (
        <div className="space-y-4">
          <div className="rounded-xl border border-blue-100 bg-blue-50/70 p-3.5 text-xs text-blue-900">
            Thứ tự ưu tiên tra cứu đơn giá: <strong>1. Khóa + Ngành</strong> → <strong>2. Theo Khóa</strong> →{' '}
            <strong>3. Theo Ngành</strong> → <strong>4. Chung toàn trường</strong>.
          </div>

          {loadingConfigs ? (
            <div className="bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-500">
              Đang tải cấu hình đơn giá...
            </div>
          ) : configs.length === 0 ? (
            <div className="bg-white p-8 rounded-2xl border border-gray-100 text-center text-sm text-gray-400">
              Chưa có cấu hình đơn giá tín chỉ nào.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {configs.map((c) => (
                <div key={c.id} className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-2">
                  <div className="flex justify-between items-center gap-2">
                    <h3 className="font-bold text-gray-900">
                      {c.major?.name || c.majorName || 'Chung tất cả các ngành'}
                    </h3>
                    <div className="flex items-center gap-1.5">
                      <span className="text-xs bg-blue-100 text-blue-800 font-semibold px-2 py-0.5 rounded">
                        {c.cohort ? `Khóa ${c.cohort}` : 'Mọi khóa'}
                      </span>
                      <button
                        type="button"
                        onClick={() => openEditConfig(c)}
                        className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:text-blue-600 hover:bg-blue-50 cursor-pointer"
                        title="Sửa đơn giá"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteConfig(c.id)}
                        className="p-1.5 rounded-lg border border-gray-200 text-gray-600 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Xóa cấu hình"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="text-sm text-gray-600">
                    Năm học: <strong>{c.academicYear}</strong> • Học kỳ: <strong>{c.semester}</strong>
                  </div>
                  <div className="text-lg font-extrabold text-blue-600 pt-2 border-t border-gray-100">
                    {formatCurrency(c.pricePerCredit)}{' '}
                    <span className="text-xs font-normal text-gray-500">/ 1 tín chỉ</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Reconciliation & Receipts View (Admin) */}
      {activeSubTab === 'reconciliation' && isAdmin && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-gray-100 shadow-xs flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-gray-700">Lọc trạng thái giao dịch:</span>
              {(['PENDING', 'CONFIRMED', 'REJECTED', ''] as const).map((st) => (
                <button
                  key={st || 'ALL'}
                  type="button"
                  onClick={() => setPaymentStatusFilter(st)}
                  className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer transition ${
                    paymentStatusFilter === st
                      ? 'bg-blue-600 text-white border-blue-600'
                      : 'bg-white text-gray-600 border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  {st === 'PENDING'
                    ? 'Chờ đối soát'
                    : st === 'CONFIRMED'
                    ? 'Đã xác nhận'
                    : st === 'REJECTED'
                    ? 'Đã từ chối'
                    : 'Tất cả'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={fetchPayments}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Làm mới
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingPayments ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải giao dịch thanh toán...</div>
            ) : payments.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Không có giao dịch nào phù hợp với bộ lọc hiện tại.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="bg-gray-50 border-b border-gray-100 text-gray-500 font-semibold text-xs">
                      <th className="py-3 px-4">Số Biên Lai / Mã GD</th>
                      <th className="py-3 px-4">Sinh Viên / Hóa Đơn</th>
                      <th className="py-3 px-4">Số Tiền</th>
                      <th className="py-3 px-4">Phương Thức</th>
                      <th className="py-3 px-4">Trạng Thái</th>
                      <th className="py-3 px-4 text-right">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100 text-xs">
                    {payments.map((p: any) => {
                      const stName =
                        p.invoice?.student?.user?.profile?.fullName ||
                        p.student?.user?.profile?.fullName ||
                        'Sinh viên';
                      const stCode =
                        p.invoice?.student?.studentCode || p.student?.studentCode || '';
                      return (
                        <tr key={p.id} className="hover:bg-gray-50/50">
                          <td className="py-3 px-4">
                            <div className="font-mono font-bold text-gray-900">
                              {p.receiptNumber || p.id.slice(0, 8)}
                            </div>
                            {p.transactionRef && (
                              <div className="text-[11px] text-gray-500 font-mono">
                                Ref: {p.transactionRef}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-gray-900">
                              {stName} {stCode ? `(${stCode})` : ''}
                            </div>
                            <div className="text-[11px] text-gray-500">
                              Phiếu #{p.invoice?.invoiceNumber || p.invoiceId?.slice(0, 8)}
                            </div>
                          </td>
                          <td className="py-3 px-4 font-extrabold text-emerald-700">
                            {formatCurrency(p.amount)}
                          </td>
                          <td className="py-3 px-4 font-medium text-gray-700">{p.paymentMethod}</td>
                          <td className="py-3 px-4">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                p.status === 'CONFIRMED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : p.status === 'REJECTED'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {p.status === 'CONFIRMED'
                                ? 'Đã xác nhận'
                                : p.status === 'REJECTED'
                                ? 'Từ chối'
                                : 'Chờ đối soát'}
                            </span>
                            {p.rejectReason && (
                              <div className="text-[11px] text-rose-600 mt-0.5">{p.rejectReason}</div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              {p.status === 'PENDING' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={reconcilingId === p.id}
                                    onClick={() => setConfirmPaymentTarget(p)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50 cursor-pointer"
                                  >
                                    Xác Nhận Thu
                                  </button>
                                  <button
                                    type="button"
                                    disabled={reconcilingId === p.id}
                                    onClick={() => handleRejectPayment(p.id)}
                                    className="px-2.5 py-1 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold disabled:opacity-50 cursor-pointer"
                                  >
                                    Từ Chối
                                  </button>
                                </>
                              )}
                              {(p.status === 'CONFIRMED' || !p.status) && (
                                <button
                                  type="button"
                                  onClick={() => handleOpenReceipt(p.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100 font-semibold cursor-pointer"
                                >
                                  <Receipt className="w-3.5 h-3.5" /> Biên Lai
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Policy Exemptions View (Admin) */}
      {activeSubTab === 'exemptions' && isAdmin && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <form
            onSubmit={handleCreateExemption}
            className="bg-white p-5 rounded-2xl border border-gray-100 shadow-sm space-y-3 h-fit"
          >
            <div className="flex items-center gap-2 border-b border-gray-100 pb-2.5">
              <Award className="w-4 h-4 text-blue-600" />
              <h3 className="text-sm font-bold text-gray-900">Thêm Chính Sách Miễn Giảm</h3>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Mã chính sách *</label>
              <input
                required
                type="text"
                placeholder="VD: CON_THUONG_BINH, HO_NGHEO..."
                value={exemptionForm.policyCode}
                onChange={(e) => setExemptionForm({ ...exemptionForm, policyCode: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Tên chính sách *</label>
              <input
                required
                type="text"
                placeholder="Miễn giảm 50% học phí diện chính sách"
                value={exemptionForm.name}
                onChange={(e) => setExemptionForm({ ...exemptionForm, name: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Tỷ lệ miễn giảm (%) *</label>
              <input
                required
                type="number"
                min={1}
                max={100}
                value={exemptionForm.discountPercent}
                onChange={(e) =>
                  setExemptionForm({ ...exemptionForm, discountPercent: Number(e.target.value) })
                }
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">Mô tả điều kiện</label>
              <textarea
                rows={2}
                value={exemptionForm.description}
                onChange={(e) => setExemptionForm({ ...exemptionForm, description: e.target.value })}
                className="w-full px-3 py-2 border border-gray-200 rounded-xl text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={savingExemption}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              {savingExemption ? 'Đang lưu...' : 'Tạo Chính Sách'}
            </button>
          </form>

          <div className="lg:col-span-2 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
            {loadingExemptions ? (
              <div className="p-10 text-center text-sm text-gray-500">Đang tải chính sách miễn giảm...</div>
            ) : policyExemptions.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-400">
                Chưa có chính sách miễn giảm học phí nào.
              </div>
            ) : (
              <div className="divide-y divide-gray-100">
                {policyExemptions.map((pol: any) => (
                  <div key={pol.id} className="p-4 flex items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold bg-blue-50 text-blue-700 px-2 py-0.5 rounded">
                          {pol.policyCode}
                        </span>
                        <span className="font-bold text-sm text-gray-900">{pol.name}</span>
                        <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-bold">
                          Giảm {pol.discountPercent}%
                        </span>
                      </div>
                      {pol.description && <p className="text-xs text-gray-500 mt-1">{pol.description}</p>}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteExemption(pol.id)}
                      className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                      title="Xóa chính sách"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Chi tiết Hóa đơn */}
      {detailInvoice && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-gray-100 max-h-[88vh] overflow-y-auto space-y-4">
            <div className="flex justify-between items-center pb-3 border-b border-gray-100">
              <h3 className="text-base font-bold text-gray-900">
                Chi Tiết Phiếu #{detailInvoice.invoiceNumber || detailInvoice.id}
              </h3>
              <button onClick={() => setDetailInvoice(null)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {Array.isArray(detailInvoice.items) && detailInvoice.items.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-gray-700">Chi tiết các môn học đã tính phí</h4>
                <div className="border border-gray-100 rounded-xl overflow-hidden text-xs">
                  <table className="w-full text-left">
                    <thead className="bg-gray-50 text-gray-500 border-b border-gray-100">
                      <tr>
                        <th className="py-2 px-3">Lớp / Môn</th>
                        <th className="py-2 px-3 text-center">TC</th>
                        <th className="py-2 px-3 text-right">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {detailInvoice.items.map((it: any, idx: number) => (
                        <tr key={idx}>
                          <td className="py-2 px-3">
                            <span className="font-mono font-semibold">{it.classCode}</span> - {it.courseName}
                          </td>
                          <td className="py-2 px-3 text-center">{it.credits}</td>
                          <td className="py-2 px-3 text-right font-semibold">{formatCurrency(it.subtotal)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {Array.isArray(detailInvoice.extraFees) && detailInvoice.extraFees.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <h4 className="font-bold text-gray-700">Khoản thu thêm</h4>
                {detailInvoice.extraFees.map((f: any, idx: number) => (
                  <div key={idx} className="flex justify-between bg-gray-50 px-3 py-2 rounded-lg">
                    <span>{f.name}</span>
                    <strong>{formatCurrency(f.amount)}</strong>
                  </div>
                ))}
              </div>
            )}

            {Array.isArray(detailInvoice.payments) && detailInvoice.payments.length > 0 && (
              <div className="space-y-1.5 text-xs">
                <h4 className="font-bold text-gray-700">Lịch sử thanh toán</h4>
                {detailInvoice.payments.map((p: any, idx: number) => (
                  <div
                    key={p.id || idx}
                    className="flex items-center justify-between gap-2 bg-emerald-50/70 px-3 py-2 rounded-lg text-emerald-900"
                  >
                    <div>
                      <span>
                        {p.paymentMethod} {p.transactionRef ? `(${p.transactionRef})` : ''}
                      </span>
                      {p.status && (
                        <span className="ml-2 text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-emerald-200">
                          {p.status}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <strong>{formatCurrency(p.amount)}</strong>
                      {p.id && (!p.status || p.status === 'CONFIRMED') && (
                        <button
                          type="button"
                          onClick={() => handleOpenReceipt(p.id)}
                          className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                        >
                          <Receipt className="w-3 h-3" /> Biên lai
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Tạo / Sửa Cấu hình Học Phí */}
      {showConfigModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">
                {editingConfigId ? 'Cập Nhật Đơn Giá Tín Chỉ' : 'Thiết Lập Đơn Giá Tín Chỉ'}
              </h3>
              <button onClick={() => setShowConfigModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfigSubmit} className="py-4 space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Năm học *</label>
                  <input
                    required
                    type="text"
                    value={configForm.academicYear}
                    onChange={(e) => setConfigForm({ ...configForm, academicYear: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Học kỳ *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={3}
                    value={configForm.semester}
                    onChange={(e) => setConfigForm({ ...configForm, semester: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Đơn giá / 1 Tín chỉ (VNĐ) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  step="1000"
                  value={configForm.pricePerCredit}
                  onChange={(e) => setConfigForm({ ...configForm, pricePerCredit: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Khóa áp dụng (để trống = mọi khóa)</label>
                <input
                  type="text"
                  placeholder="Vd: K18"
                  value={configForm.cohort || ''}
                  onChange={(e) => setConfigForm({ ...configForm, cohort: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Ngành áp dụng (để trống = mọi ngành)</label>
                <SearchableSelect
                  options={[
                    { value: '', label: '-- Chung tất cả các ngành --' },
                    ...majors.map((m) => ({ value: m.id, label: `${m.code} - ${m.name}` })),
                  ]}
                  value={configForm.majorId || ''}
                  onChange={(val) => setConfigForm({ ...configForm, majorId: val })}
                  placeholder="-- Chung tất cả các ngành --"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowConfigModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {savingConfig ? 'Đang lưu...' : 'Lưu Cấu Hình'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Phát hành Hóa đơn (Batch / Single) */}
      {showGenerateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl border border-gray-100 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900">Phát Hành Hóa Đơn Học Phí</h3>
              <button onClick={() => setShowGenerateModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2 mt-4">
              <button
                type="button"
                onClick={() => setGenerateMode('BATCH')}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  generateMode === 'BATCH'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200'
                }`}
              >
                Phát Hành Hàng Loạt
              </button>
              <button
                type="button"
                onClick={() => setGenerateMode('SINGLE')}
                className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                  generateMode === 'SINGLE'
                    ? 'bg-emerald-600 text-white border-emerald-600'
                    : 'bg-white text-gray-600 border-gray-200'
                }`}
              >
                Phát Hành 1 Sinh Viên
              </button>
            </div>

            <form onSubmit={handleGenerateInvoices} className="py-4 space-y-3 text-sm">
              {generateMode === 'SINGLE' && (
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Sinh Viên *</label>
                  <SearchableSelect
                    options={students.map((st) => ({
                      value: st.id,
                      label: `${st.studentCode || st.code || ''} - ${st.user?.profile?.fullName || st.fullName || ''}`,
                      subLabel: st.cohort ? `Khóa ${st.cohort}` : undefined,
                    }))}
                    value={generateForm.studentId}
                    onChange={(val) => setGenerateForm({ ...generateForm, studentId: val })}
                    placeholder="-- Chọn Sinh Viên --"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Năm học *</label>
                  <input
                    required
                    type="text"
                    value={generateForm.academicYear}
                    onChange={(e) => setGenerateForm({ ...generateForm, academicYear: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Học kỳ *</label>
                  <input
                    required
                    type="number"
                    min={1}
                    max={3}
                    value={generateForm.semester}
                    onChange={(e) => setGenerateForm({ ...generateForm, semester: Number(e.target.value) })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Hạn đóng học phí *</label>
                <input
                  required
                  type="date"
                  value={generateForm.dueDate}
                  onChange={(e) => setGenerateForm({ ...generateForm, dueDate: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              {generateMode === 'BATCH' && (
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Lọc theo Khóa (tuỳ chọn)</label>
                    <input
                      type="text"
                      placeholder="Vd: K18"
                      value={generateForm.cohort}
                      onChange={(e) => setGenerateForm({ ...generateForm, cohort: e.target.value })}
                      className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Lọc theo Ngành (tuỳ chọn)</label>
                    <SearchableSelect
                      minItemsForSearch={0}
                      value={generateForm.majorId}
                      onChange={(val) => setGenerateForm({ ...generateForm, majorId: val })}
                      placeholder="Tất cả ngành"
                      searchPlaceholder="Tìm theo mã hoặc tên ngành..."
                      options={[
                        { value: '', label: 'Tất cả ngành' },
                        ...majors.map((m) => ({
                          value: m.id,
                          label: `${m.code} - ${m.name}`,
                        })),
                      ]}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Tên phụ phí (tuỳ chọn)</label>
                  <input
                    type="text"
                    placeholder="Vd: BHYT"
                    value={generateForm.extraFeeName}
                    onChange={(e) => setGenerateForm({ ...generateForm, extraFeeName: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Số tiền phụ phí</label>
                  <input
                    type="number"
                    min={0}
                    value={generateForm.extraFeeAmount}
                    onChange={(e) =>
                      setGenerateForm({ ...generateForm, extraFeeAmount: Number(e.target.value) })
                    }
                    className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                  />
                </div>
              </div>

              {generateReport && (
                <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-xs space-y-1">
                  <div>
                    Tạo mới: <strong>{generateReport.generatedCount ?? 0}</strong> • Cập nhật:{' '}
                    <strong>{generateReport.updatedCount ?? 0}</strong> • Bỏ qua:{' '}
                    <strong>{generateReport.skippedCount ?? 0}</strong>
                  </div>
                </div>
              )}

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowGenerateModal(false)}
                  className="px-4 py-2 bg-gray-100 rounded-xl font-medium"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={generating}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-medium cursor-pointer"
                >
                  {generating ? 'Đang phát hành...' : 'Xác Nhận Phát Hành'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Thanh Toán & Gạch Nợ */}
      {showPaymentModal && selectedInvoice && (() => {
        const remainingDebt =
          selectedInvoice.remainingAmount ??
          Math.max(
            0,
            Number(selectedInvoice.totalAmount || 0) - Number(selectedInvoice.paidAmount || 0)
          );
        return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-gray-100">
            <div className="flex justify-between items-center pb-4 border-b border-gray-100">
              <h3 className="text-lg font-bold text-gray-900 flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-600" />
                {isStudent ? 'Gửi Yêu Cầu Thanh Toán Trực Tuyến' : 'Xác Nhận Gạch Nợ Học Phí'} #{selectedInvoice.invoiceNumber || selectedInvoice.id.slice(0, 8)}
              </h3>
              <button onClick={() => setShowPaymentModal(false)} className="text-gray-400 hover:text-gray-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handlePaymentSubmit} className="py-4 space-y-3 text-sm">
              <div className="p-3 bg-gray-50 rounded-xl space-y-1 text-xs">
                <div className="flex justify-between text-gray-600">
                  <span>Sinh viên:</span>
                  <strong>
                    {selectedInvoice.student?.user?.profile?.fullName ||
                      selectedInvoice.studentName ||
                      'Sinh viên'}
                  </strong>
                </div>
                <div className="flex justify-between text-gray-600">
                  <span>Số tiền còn nợ:</span>
                  <strong className="text-emerald-700 text-sm">
                    {formatCurrency(remainingDebt)}
                  </strong>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Số tiền thanh toán *</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={remainingDebt > 0 ? remainingDebt : undefined}
                  value={paymentForm.amount}
                  onChange={(e) => setPaymentForm({ ...paymentForm, amount: Number(e.target.value) })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Phương thức thanh toán</label>
                <select
                  value={paymentForm.paymentMethod}
                  onChange={(e: any) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl bg-white"
                >
                  <option value="BANK_TRANSFER">Chuyển khoản Ngân hàng (Bank Transfer)</option>
                  <option value="VNPAY">Cổng VNPAY</option>
                  <option value="MOMO">Ví MoMo</option>
                  {isAdmin && <option value="CASH">Tiền mặt tại phòng Tài Vụ</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Mã giao dịch (Transaction Ref)</label>
                <input
                  type="text"
                  placeholder="Nhập mã giao dịch đối soát (nếu có)..."
                  value={paymentForm.transactionRef || ''}
                  onChange={(e) => setPaymentForm({ ...paymentForm, transactionRef: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-xl"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPaymentModal(false)}
                  className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl font-medium"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={paying || remainingDebt <= 0}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl font-medium shadow-sm cursor-pointer"
                >
                  {paying
                    ? 'Đang xử lý...'
                    : isStudent
                    ? 'Gửi Lệnh Thanh Toán Chờ Đối Soát'
                    : 'Xác Nhận Gạch Nợ'}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Modal: Biên Lai Thanh Toán In Ấn (Official Receipt) */}
      {receiptData && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 space-y-4">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <div className="flex items-center gap-2">
                <Receipt className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-gray-900">Biên Lai Thu Học Phí</h3>
              </div>
              <button
                onClick={() => setReceiptData(null)}
                className="text-gray-400 hover:text-gray-600 cursor-pointer print:hidden"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2 text-xs bg-gray-50 p-4 rounded-xl border border-gray-200">
              <div className="flex justify-between">
                <span className="text-gray-500">Số biên lai:</span>
                <strong className="font-mono text-gray-900">
                  {receiptData.receiptNumber || receiptData.id}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Phiếu báo học phí:</span>
                <strong className="font-mono">
                  #{receiptData.invoice?.invoiceNumber || receiptData.invoiceNumber || '—'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Sinh viên:</span>
                <strong>
                  {receiptData.student?.fullName ||
                    receiptData.invoice?.student?.user?.profile?.fullName ||
                    'Sinh viên'}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-500">Phương thức:</span>
                <strong>{receiptData.paymentMethod}</strong>
              </div>
              {receiptData.transactionRef && (
                <div className="flex justify-between">
                  <span className="text-gray-500">Mã giao dịch:</span>
                  <strong className="font-mono">{receiptData.transactionRef}</strong>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-gray-500">Ngày xác nhận:</span>
                <strong>
                  {receiptData.paidAt || receiptData.confirmedAt || receiptData.createdAt
                    ? new Date(
                        receiptData.paidAt || receiptData.confirmedAt || receiptData.createdAt
                      ).toLocaleString('vi-VN')
                    : '—'}
                </strong>
              </div>
              <div className="pt-2 border-t border-gray-200 flex justify-between text-sm">
                <span className="font-bold text-gray-700">Số tiền đã thu:</span>
                <strong className="text-emerald-700 font-extrabold">
                  {formatCurrency(receiptData.amount)}
                </strong>
              </div>
            </div>

            <div className="flex justify-end gap-2 print:hidden">
              <button
                type="button"
                onClick={() => setReceiptData(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-4 h-4" /> In Biên Lai
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal xác nhận gạch nợ (in-page, tránh thao tác nhầm) */}
      {confirmPaymentTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-gray-100 space-y-4">
            <h3 className="text-base font-bold text-gray-900">Xác Nhận Gạch Nợ Học Phí</h3>
            <p className="text-xs text-gray-600 leading-relaxed">
              Xác nhận đã nhận được giao dịch{' '}
              <strong>{formatCurrency(confirmPaymentTarget.amount)}</strong> và gạch nợ hóa đơn liên quan?
              Thao tác này không thể hoàn tác.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmPaymentTarget(null)}
                className="px-4 py-2 rounded-xl border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = confirmPaymentTarget;
                  setConfirmPaymentTarget(null);
                  if (target?.id) void handleConfirmPayment(target.id);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
              >
                Xác Nhận Gạch Nợ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
