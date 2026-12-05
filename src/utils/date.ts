/**
 * Trả về ngày theo múi giờ địa phương dạng YYYY-MM-DD.
 * Không dùng `toISOString()` vì hàm đó trả ngày UTC (VN UTC+7 sẽ bị lùi 1 ngày
 * trong khoảng 00:00 - 06:59).
 */
export const toLocalDateInputValue = (date: Date = new Date()): string => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};
