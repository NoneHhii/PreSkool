import React, { useState, useCallback, useEffect } from 'react';
import { CheckCircle, AlertCircle, Info, X, AlertTriangle, Loader2 } from 'lucide-react';

export interface LmsToastState {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

/**
 * Hook quản lý thông báo toast in-page cho các thao tác CRUD trong LMS.
 */
export function useLmsToast(durationMs = 3500) {
  const [toast, setToast] = useState<LmsToastState | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'error' | 'info' = 'success') => {
      setToast({ id: Date.now(), type, message });
    },
    []
  );

  const clearToast = useCallback(() => {
    setToast(null);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast((curr) => (curr?.id === toast.id ? null : curr));
    }, durationMs);
    return () => clearTimeout(timer);
  }, [toast, durationMs]);

  return { toast, showToast, clearToast };
}

/**
 * Hook lắng nghe phím Escape để đóng modal in-page.
 */
export function useEscapeKey(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);
}

export const LmsToast: React.FC<{
  toast: LmsToastState | null;
  onClose: () => void;
}> = ({ toast, onClose }) => {
  if (!toast) return null;

  const styles =
    toast.type === 'error'
      ? 'border-rose-200 bg-rose-50 text-rose-900'
      : toast.type === 'info'
      ? 'border-blue-200 bg-blue-50 text-blue-900'
      : 'border-emerald-200 bg-emerald-50 text-emerald-900';

  const Icon =
    toast.type === 'error'
      ? AlertCircle
      : toast.type === 'info'
      ? Info
      : CheckCircle;

  const iconColor =
    toast.type === 'error'
      ? 'text-rose-600'
      : toast.type === 'info'
      ? 'text-blue-600'
      : 'text-emerald-600';

  return (
    <div className="fixed bottom-5 right-5 z-[70] max-w-sm animate-in fade-in slide-in-from-bottom-3">
      <div className={`flex items-start gap-2.5 rounded-2xl border px-4 py-3 shadow-lg ${styles}`}>
        <Icon className={`h-4 w-4 shrink-0 mt-0.5 ${iconColor}`} />
        <p className="text-xs font-semibold leading-relaxed flex-1">{toast.message}</p>
        <button
          type="button"
          onClick={onClose}
          className="text-gray-400 hover:text-gray-700 cursor-pointer shrink-0"
          aria-label="Đóng thông báo"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};

export interface LmsConfirmModalProps {
  open: boolean;
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Modal xác nhận in-page thay thế hoàn toàn window.confirm của trình duyệt.
 */
export const LmsConfirmModal: React.FC<LmsConfirmModalProps> = ({
  open,
  title = 'Xác Nhận Thao Tác',
  message,
  confirmText = 'Xác Nhận',
  cancelText = 'Hủy',
  danger = true,
  onConfirm,
  onCancel,
}) => {
  useEscapeKey(open, onCancel);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 backdrop-blur-xs p-4 animate-in fade-in">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl border border-gray-100 space-y-4">
        <div className="flex items-start gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
              danger ? 'bg-rose-50 text-rose-600' : 'bg-blue-50 text-blue-600'
            }`}
          >
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="space-y-1 flex-1">
            <h3 className="text-sm font-bold text-gray-900">{title}</h3>
            <p className="text-xs text-gray-600 leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-50 transition cursor-pointer"
          >
            {cancelText}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`rounded-xl px-4 py-2 text-xs font-semibold text-white transition shadow-xs cursor-pointer ${
              danger ? 'bg-rose-600 hover:bg-rose-700' : 'bg-blue-600 hover:bg-blue-700'
            }`}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Nút Submit kèm spinner loading + khóa chống spam khi đang gọi API.
 */
export const LmsSubmitButton: React.FC<{
  loading: boolean;
  label: string;
  loadingLabel?: string;
  className?: string;
}> = ({
  loading,
  label,
  loadingLabel = 'Đang xử lý...',
  className = 'bg-blue-600 hover:bg-blue-700 text-white',
}) => (
  <button
    type="submit"
    disabled={loading}
    className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed ${className}`}
  >
    {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
    <span>{loading ? loadingLabel : label}</span>
  </button>
);
