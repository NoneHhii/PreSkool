import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Search,
  Filter,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  MoreVertical,
  ChevronLeft,
  ChevronRight,
  Eye,
  Edit2,
  Trash2,
  X
} from 'lucide-react';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T, index: number) => React.ReactNode;
  sortable?: boolean;
  sortValue?: (row: T) => string | number;
  searchValue?: (row: T) => string;
  className?: string;
}

export interface DataTableFilter<T> {
  key: string;
  label: string;
  options: { label: string; value: string }[];
  match: (row: T, value: string) => boolean;
}

interface DataTableProps<T> {
  title?: string;
  data: T[];
  columns: Column<T>[];
  keyExtractor: (row: T) => string;
  isLoading?: boolean;
  emptyMessage?: string;
  onEdit?: (row: T) => void;
  onDelete?: (row: T) => void;
  onView?: (row: T) => void;
  customActions?: (row: T) => React.ReactNode;
  enableSelection?: boolean;
  bulkActions?: (selectedRows: T[], clearSelection: () => void) => React.ReactNode;
  filters?: DataTableFilter<T>[];
}

function extractPrimitiveSearchText(val: unknown, depth = 0): string {
  if (val === null || val === undefined || depth > 2) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return String(val);
  }
  if (Array.isArray(val)) {
    return val.map((item) => extractPrimitiveSearchText(item, depth + 1)).join(' ');
  }
  if (typeof val === 'object') {
    return Object.values(val as Record<string, unknown>)
      .map((item) => extractPrimitiveSearchText(item, depth + 1))
      .join(' ');
  }
  return '';
}

export function DataTable<T extends Record<string, any>>({
  title,
  data,
  columns,
  keyExtractor,
  isLoading = false,
  emptyMessage = 'No data available',
  onEdit,
  onDelete,
  onView,
  customActions,
  enableSelection = false,
  bulkActions,
  filters,
}: DataTableProps<T>) {
  const [searchTerm, setSearchTerm] = useState('');
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);
  const [showFilterPanel, setShowFilterPanel] = useState(false);
  const [activeFilters, setActiveFilters] = useState<Record<string, string>>({});
  const filterPopoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!activeMenuId) return;
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-datatable-menu]')) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [activeMenuId]);

  useEffect(() => {
    if (!showFilterPanel) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (filterPopoverRef.current && !filterPopoverRef.current.contains(e.target as Node)) {
        setShowFilterPanel(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showFilterPanel]);

  // Clear stale selected IDs when underlying data changes
  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const validIds = new Set(data.map(keyExtractor));
      const next = new Set([...prev].filter((id) => validIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [data, keyExtractor]);

  const activeFilterCount = useMemo(
    () => Object.values(activeFilters).filter(Boolean).length,
    [activeFilters]
  );

  // Filter based on activeFilters & search term
  const filteredData = useMemo(() => {
    let result = data;

    if (filters && activeFilterCount > 0) {
      result = result.filter((row) =>
        filters.every((f) => {
          const val = activeFilters[f.key];
          return !val || f.match(row, val);
        })
      );
    }

    if (!searchTerm.trim()) return result;
    const term = searchTerm.toLowerCase();
    return result.filter((row) => {
      const colMatch = columns.some((col) => {
        if (col.searchValue) {
          return col.searchValue(row).toLowerCase().includes(term);
        }
        return false;
      });
      if (colMatch) return true;
      return Object.values(row).some((val) =>
        extractPrimitiveSearchText(val).toLowerCase().includes(term)
      );
    });
  }, [data, searchTerm, filters, activeFilters, activeFilterCount, columns]);

  // Apply sorting
  const sortedData = useMemo(() => {
    if (!sortConfig) return filteredData;
    const targetCol = columns.find((c) => c.key === sortConfig.key);
    if (!targetCol) return filteredData;

    const getVal = (row: T): string | number => {
      if (targetCol.sortValue) return targetCol.sortValue(row);
      const raw = row[targetCol.key];
      if (typeof raw === 'number') return raw;
      if (raw === null || raw === undefined) return '';
      if (typeof raw === 'object') return extractPrimitiveSearchText(raw).trim();
      return String(raw);
    };

    const sorted = [...filteredData].sort((a, b) => {
      const va = getVal(a);
      const vb = getVal(b);
      if (typeof va === 'number' && typeof vb === 'number') {
        return sortConfig.direction === 'asc' ? va - vb : vb - va;
      }
      const cmp = String(va).localeCompare(String(vb), 'vi', { numeric: true, sensitivity: 'base' });
      return sortConfig.direction === 'asc' ? cmp : -cmp;
    });
    return sorted;
  }, [filteredData, sortConfig, columns]);

  // Pagination calculation
  const totalPages = Math.ceil(sortedData.length / rowsPerPage) || 1;
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * rowsPerPage;
  const paginatedData = useMemo(
    () => sortedData.slice(startIndex, startIndex + rowsPerPage),
    [sortedData, startIndex, rowsPerPage]
  );

  const handleSortColumn = (colKey: string) => {
    setSortConfig((prev) => {
      if (!prev || prev.key !== colKey) return { key: colKey, direction: 'asc' };
      if (prev.direction === 'asc') return { key: colKey, direction: 'desc' };
      return null;
    });
    setCurrentPage(1);
  };

  const firstSortableCol = columns.find((c) => c.sortable) || columns[0];
  const handleGlobalSortAZ = () => {
    if (!firstSortableCol) return;
    handleSortColumn(firstSortableCol.key);
  };

  // Toggle selection
  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(new Set(paginatedData.map(keyExtractor)));
    } else {
      setSelectedIds(new Set());
    }
  };

  const handleSelectRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedRows = useMemo(
    () => data.filter((row) => selectedIds.has(keyExtractor(row))),
    [data, selectedIds, keyExtractor]
  );

  const clearSelection = () => setSelectedIds(new Set());

  const isGlobalSortActive = Boolean(sortConfig);
  const globalSortLabel =
    sortConfig?.direction === 'desc' ? 'Sort By Z-A' : 'Sort By A-Z';

  return (
    <div className="rounded-xl border border-gray-100 bg-white shadow-xs overflow-hidden">
      {/* Top Header */}
      {title && (
        <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold text-gray-900">{title}</h2>
          <div className="flex items-center gap-2">
            {filters && filters.length > 0 && (
              <div className="relative" ref={filterPopoverRef}>
                <button
                  type="button"
                  onClick={() => setShowFilterPanel((prev) => !prev)}
                  className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                    activeFilterCount > 0 || showFilterPanel
                      ? 'border-blue-300 bg-blue-50 text-blue-700'
                      : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                  }`}
                >
                  <Filter className={`h-3.5 w-3.5 ${activeFilterCount > 0 ? 'text-blue-600' : 'text-gray-400'}`} />
                  <span>Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
                </button>

                {showFilterPanel && (
                  <div className="absolute right-0 z-30 mt-2 w-72 rounded-xl border border-gray-200 bg-white p-4 shadow-xl space-y-3 animate-in fade-in">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                      <span className="text-xs font-bold text-gray-800">Bộ Lọc Dữ Liệu</span>
                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilters({});
                            setCurrentPage(1);
                          }}
                          className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Xóa bộ lọc
                        </button>
                      )}
                    </div>
                    {filters.map((f) => (
                      <div key={f.key} className="space-y-1">
                        <label className="text-[11px] font-semibold text-gray-600">{f.label}</label>
                        <select
                          value={activeFilters[f.key] || ''}
                          onChange={(e) => {
                            setActiveFilters((prev) => ({ ...prev, [f.key]: e.target.value }));
                            setCurrentPage(1);
                          }}
                          className="w-full rounded-lg border border-gray-200 bg-gray-50/70 px-2.5 py-1.5 text-xs text-gray-800 outline-none focus:border-blue-500 focus:bg-white"
                        >
                          <option value="">-- Tất cả --</option>
                          {f.options.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {firstSortableCol && (
              <button
                type="button"
                onClick={handleGlobalSortAZ}
                title={`Sắp xếp theo ${firstSortableCol.header}`}
                className={`flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                  isGlobalSortActive
                    ? 'border-blue-300 bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {sortConfig?.direction === 'asc' ? (
                  <ArrowUp className="h-3.5 w-3.5 text-blue-600" />
                ) : sortConfig?.direction === 'desc' ? (
                  <ArrowDown className="h-3.5 w-3.5 text-blue-600" />
                ) : (
                  <ArrowUpDown className="h-3.5 w-3.5 text-gray-400" />
                )}
                <span>{globalSortLabel}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bulk Selection Bar */}
      {enableSelection && selectedIds.size > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-blue-100 bg-blue-50/70 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-semibold text-blue-900">
            <span>Đã chọn {selectedIds.size} mục</span>
            <button
              type="button"
              onClick={clearSelection}
              className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-blue-700 hover:bg-blue-100 cursor-pointer"
            >
              <X className="h-3 w-3" />
              <span>Bỏ chọn</span>
            </button>
          </div>
          {bulkActions && <div className="flex items-center gap-2">{bulkActions(selectedRows, clearSelection)}</div>}
        </div>
      )}

      {/* Control bar: Rows per page & Search */}
      <div className="flex flex-col gap-3 border-b border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <span>Row Per Page</span>
          <select
            value={rowsPerPage}
            onChange={(e) => {
              setRowsPerPage(Number(e.target.value));
              setCurrentPage(1);
            }}
            className="rounded-lg border border-gray-200 bg-gray-50/50 px-2.5 py-1.5 text-xs font-medium text-gray-700 outline-none focus:border-blue-500"
          >
            <option value={5}>5</option>
            <option value={10}>10</option>
            <option value={20}>20</option>
            <option value={50}>50</option>
          </select>
          <span>Entries</span>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-gray-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            placeholder="Search..."
            className="w-full rounded-lg border border-gray-200 bg-gray-50/50 py-1.5 pl-8 pr-3 text-xs text-gray-800 placeholder-gray-400 outline-none focus:border-blue-500 focus:bg-white"
          />
        </div>
      </div>

      {/* Table Content */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-gray-600">
          <thead className="border-b border-gray-100 bg-gray-50/70 text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
            <tr>
              {enableSelection && (
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    checked={
                      paginatedData.length > 0 &&
                      paginatedData.every((row) => selectedIds.has(keyExtractor(row)))
                    }
                    onChange={handleSelectAll}
                    className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                  />
                </th>
              )}
              {columns.map((col) => {
                const isSorted = sortConfig?.key === col.key;
                return (
                  <th
                    key={col.key}
                    onClick={col.sortable ? () => handleSortColumn(col.key) : undefined}
                    className={`px-4 py-3 ${col.sortable ? 'cursor-pointer select-none hover:bg-gray-100/70 hover:text-gray-700 transition' : ''} ${col.className || ''}`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span>{col.header}</span>
                      {col.sortable && (
                        isSorted && sortConfig?.direction === 'asc' ? (
                          <ArrowUp className="h-3 w-3 text-blue-600 shrink-0" />
                        ) : isSorted && sortConfig?.direction === 'desc' ? (
                          <ArrowDown className="h-3 w-3 text-blue-600 shrink-0" />
                        ) : (
                          <ArrowUpDown className="h-3 w-3 text-gray-400 shrink-0" />
                        )
                      )}
                    </div>
                  </th>
                );
              })}
              {(onEdit || onDelete || onView || customActions) && (
                <th className="w-16 px-4 py-3 text-right">Action</th>
              )}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 font-normal">
            {isLoading ? (
              <tr>
                <td
                  colSpan={columns.length + (enableSelection ? 1 : 0) + 1}
                  className="px-4 py-12 text-center text-gray-400"
                >
                  <div className="inline-flex items-center gap-2">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
                    <span>Loading data...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedData.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + (enableSelection ? 1 : 0) + 1}
                  className="px-4 py-12 text-center text-gray-400"
                >
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              paginatedData.map((row, index) => {
                const rowId = keyExtractor(row);
                const isSelected = selectedIds.has(rowId);
                const isMenuOpen = activeMenuId === rowId;

                return (
                  <tr
                    key={rowId}
                    className={`transition hover:bg-gray-50/80 ${
                      isSelected ? 'bg-blue-50/30' : ''
                    }`}
                  >
                    {enableSelection && (
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleSelectRow(rowId)}
                          className="h-3.5 w-3.5 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                      </td>
                    )}

                    {columns.map((col) => (
                      <td key={col.key} className={`px-4 py-3 text-gray-700 ${col.className || ''}`}>
                        {col.render ? col.render(row, index) : row[col.key]}
                      </td>
                    ))}

                    {(onEdit || onDelete || onView || customActions) && (
                      <td className="relative px-4 py-3 text-right">
                        <div className="inline-block text-left" data-datatable-menu="true">
                          <button
                            onClick={() => setActiveMenuId(isMenuOpen ? null : rowId)}
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-600 transition cursor-pointer"
                          >
                            <MoreVertical className="h-4 w-4" />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-4 z-20 mt-1 w-32 rounded-lg border border-gray-100 bg-white py-1 shadow-lg ring-1 ring-black/5 animate-in fade-in">
                              {onView && (
                                <button
                                  onClick={() => {
                                    setActiveMenuId(null);
                                    onView(row);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5 text-gray-500" />
                                  <span>View</span>
                                </button>
                              )}
                              {onEdit && (
                                <button
                                  onClick={() => {
                                    setActiveMenuId(null);
                                    onEdit(row);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50 cursor-pointer"
                                >
                                  <Edit2 className="h-3.5 w-3.5 text-blue-500" />
                                  <span>Edit</span>
                                </button>
                              )}
                              {customActions && customActions(row)}
                              {onDelete && (
                                <button
                                  onClick={() => {
                                    setActiveMenuId(null);
                                    onDelete(row);
                                  }}
                                  className="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Delete</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex flex-col gap-3 border-t border-gray-100 p-4 sm:flex-row sm:items-center sm:justify-between text-xs text-gray-500">
        <div>
          Showing {sortedData.length === 0 ? 0 : startIndex + 1} to{' '}
          {Math.min(startIndex + rowsPerPage, sortedData.length)} of {sortedData.length} entries
        </div>

        <div className="flex items-center gap-1">
          <button
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            disabled={safePage === 1}
            className="flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
            <span>Pre</span>
          </button>

          {Array.from({ length: totalPages }, (_, i) => i + 1)
            .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
            .map((page, idx, arr) => {
              const prev = arr[idx - 1];
              return (
                <React.Fragment key={page}>
                  {prev && page - prev > 1 && <span className="px-1 text-gray-400">...</span>}
                  <button
                    onClick={() => setCurrentPage(page)}
                    className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-semibold transition cursor-pointer ${
                      safePage === page
                        ? 'bg-[#3d5ee1] text-white shadow-xs'
                        : 'border border-gray-200 text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    {page}
                  </button>
                </React.Fragment>
              );
            })}

          <button
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            disabled={safePage === totalPages || totalPages === 0}
            className="flex h-8 items-center gap-1 rounded-lg border border-gray-200 px-2.5 text-xs font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}

export default DataTable;
