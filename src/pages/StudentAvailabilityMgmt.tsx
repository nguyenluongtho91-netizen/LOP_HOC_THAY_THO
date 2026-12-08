import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Clock,
  Copy,
  Download,
  Filter,
  Loader2,
  MessageCircle,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import toast from 'react-hot-toast';
import {
  DAYS_OF_WEEK,
  TIME_PERIODS,
  deleteStudentAvailability,
  fetchAllStudentAvailabilities,
  formatSlotLabel,
  makeSlotKey,
  type AvailabilitySlotKey,
  type StudentAvailabilityRecord,
} from '@/services/studentAvailabilityService';

export default function StudentAvailabilityMgmt() {
  const [records, setRecords] = useState<StudentAvailabilityRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedGrade, setSelectedGrade] = useState<string>('ALL');
  const [selectedSlot, setSelectedSlot] = useState<AvailabilitySlotKey | null>(null);
  const [copiedType, setCopiedType] = useState<'link' | 'zalo' | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const publicLink = useMemo(() => {
    if (typeof window === 'undefined') return 'https://lop-hoc-thay-tho.vercel.app/lich-ranh';
    return `${window.location.origin}/lich-ranh`;
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const list = await fetchAllStudentAvailabilities();
      setRecords(list);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Danh sách khối/lớp hiện có để lọc
  const gradeOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.grade?.trim()) set.add(r.grade.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [records]);

  // Lọc theo tìm kiếm và khối (chưa lọc theo ô bảng để ma trận vẫn phản ánh đúng)
  const baseFilteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (selectedGrade !== 'ALL' && (r.grade || '').trim() !== selectedGrade) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        r.full_name,
        r.student_code,
        r.grade,
        r.class_name,
        r.phone,
        r.custom_hours,
        r.note,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [records, searchQuery, selectedGrade]);

  // Đếm số học sinh rảnh theo từng ô Thứ x Ca
  const slotCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const day of DAYS_OF_WEEK) {
      for (const period of TIME_PERIODS) {
        counts[makeSlotKey(day.key, period.key)] = 0;
      }
    }
    for (const r of baseFilteredRecords) {
      for (const s of r.slots || []) {
        if (counts[s] !== undefined) {
          counts[s] += 1;
        }
      }
    }
    return counts;
  }, [baseFilteredRecords]);

  const maxSlotCount = useMemo(() => {
    const vals = Object.values(slotCounts);
    return vals.length > 0 ? Math.max(...vals, 1) : 1;
  }, [slotCounts]);

  // Top 3 khung giờ đông học sinh rảnh nhất
  const topSlots = useMemo(() => {
    return Object.entries(slotCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
  }, [slotCounts]);

  // Danh sách hiển thị cuối cùng (kết hợp click lọc ô trên bảng)
  const displayedRecords = useMemo(() => {
    if (!selectedSlot) return baseFilteredRecords;
    return baseFilteredRecords.filter((r) => (r.slots || []).includes(selectedSlot));
  }, [baseFilteredRecords, selectedSlot]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopiedType('link');
      toast.success('Đã copy link gửi học sinh!');
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      toast.error('Không copy được, thầy copy trực tiếp link trên màn hình giúp em.');
    }
  };

  const handleCopyZaloMessage = async () => {
    const message = `📢 LỚP HỌC THẦY THỌ\nCác em vào link bên dưới tích chọn những buổi và khung giờ em rảnh trong tuần để thầy sắp xếp lịch học phù hợp nhất nhé:\n👉 ${publicLink}\n(Không cần đăng nhập, chỉ mất 30 giây là xong!)`;
    try {
      await navigator.clipboard.writeText(message);
      setCopiedType('zalo');
      toast.success('Đã copy tin nhắn mẫu gửi nhóm Zalo!');
      setTimeout(() => setCopiedType(null), 2500);
    } catch {
      toast.error('Không copy được tin nhắn mẫu.');
    }
  };

  const handleDelete = async (rec: StudentAvailabilityRecord) => {
    const ok = window.confirm(`Xóa lịch rảnh của học sinh "${rec.full_name}"?`);
    if (!ok) return;
    setDeletingId(rec.id);
    try {
      await deleteStudentAvailability(rec.id);
      setRecords((prev) => prev.filter((item) => item.id !== rec.id));
      toast.success(`Đã xóa lịch rảnh của ${rec.full_name}.`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    if (displayedRecords.length === 0) {
      toast.error('Chưa có dữ liệu để xuất file.');
      return;
    }

    const escapeCsv = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
    const headers = [
      'Họ và tên',
      'Mã HS',
      'Khối/Lớp',
      'Lớp thầy Thọ',
      'SĐT/Zalo',
      'Các buổi rảnh',
      'Giờ rảnh cụ thể',
      'Ghi chú',
      'Nguồn gửi',
      'Cập nhật lúc',
    ];

    const rows = displayedRecords.map((r) => [
      r.full_name,
      r.student_code || '',
      r.grade || '',
      r.class_name || '',
      r.phone || '',
      (r.slots || []).map((s) => formatSlotLabel(s, true)).join(', '),
      r.custom_hours || '',
      r.note || '',
      r.source === 'portal' ? 'Cổng học sinh' : 'Link Zalo',
      new Date(r.updated_at).toLocaleString('vi-VN'),
    ]);

    const csvContent =
      '\uFEFF' +
      [headers, ...rows].map((row) => row.map((cell) => escapeCsv(String(cell))).join(',')).join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lich-ranh-hoc-sinh-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast.success('Đã xuất file Excel (CSV)!');
  };

  return (
    <div className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="rounded-3xl bg-gradient-to-r from-teal-700 via-teal-600 to-indigo-700 text-white p-5 sm:p-7 shadow-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 border border-white/25 text-xs font-black uppercase tracking-wider">
            <CalendarClock className="w-3.5 h-3.5 text-amber-300" />
            <span>Tổng Hợp Lịch Rảnh Học Sinh</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black tracking-tight">
            Xem Giờ Rảnh Học Sinh Để Xếp Lịch Lớp Học
          </h1>
          <p className="text-xs sm:text-sm text-teal-100">
            Bấm vào bất kỳ ô Thứ / Ca nào trong bảng để xem ngay danh sách học sinh rảnh giờ đó.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleCopyLink}
            className="px-3.5 py-2.5 rounded-xl bg-white text-teal-800 hover:bg-teal-50 text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
          >
            {copiedType === 'link' ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>Copy Link Gửi HS</span>
          </button>

          <button
            type="button"
            onClick={handleCopyZaloMessage}
            className="px-3.5 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-black flex items-center gap-1.5 shadow-sm cursor-pointer transition-colors"
          >
            {copiedType === 'zalo' ? <Check className="w-4 h-4" /> : <MessageCircle className="w-4 h-4" />}
            <span>Copy Tin Nhắn Zalo</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Xuất Excel</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            disabled={loading}
            className="px-3.5 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Thanh hiển thị nhanh link công khai + Khung giờ vàng */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-wider text-slate-500">
              Link công khai cho học sinh tự điền (không cần mật khẩu)
            </div>
            <div className="text-sm font-mono font-bold text-teal-700 truncate mt-0.5">
              {publicLink}
            </div>
          </div>
          <a
            href="/lich-ranh"
            target="_blank"
            rel="noreferrer"
            className="px-3.5 py-2 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-black shrink-0 text-center"
          >
            Mở thử form HS →
          </a>
        </div>

        <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200 shadow-xs">
          <div className="text-[11px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1.5 mb-2">
            <Sparkles className="w-3.5 h-3.5 text-amber-600" />
            <span>Khung giờ đông học sinh rảnh nhất</span>
          </div>
          {topSlots.length === 0 ? (
            <p className="text-xs text-amber-700 font-medium">Chưa có học sinh nào gửi lịch rảnh.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {topSlots.map(([slotKey, count]) => (
                <button
                  key={slotKey}
                  type="button"
                  onClick={() =>
                    setSelectedSlot((prev) =>
                      prev === (slotKey as AvailabilitySlotKey) ? null : (slotKey as AvailabilitySlotKey)
                    )
                  }
                  className={`px-2.5 py-1 rounded-lg text-xs font-black border cursor-pointer transition-all ${
                    selectedSlot === slotKey
                      ? 'bg-teal-600 text-white border-teal-600'
                      : 'bg-white text-amber-900 border-amber-300 hover:border-teal-500'
                  }`}
                >
                  {formatSlotLabel(slotKey, true)}: {count} HS
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bộ lọc */}
      <div className="p-4 rounded-2xl bg-white border border-slate-200 shadow-xs flex flex-col md:flex-row md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm theo tên học sinh, mã HS, lớp, SĐT hoặc giờ rảnh..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <Filter className="w-3.5 h-3.5" />
            <span>Khối/Lớp:</span>
          </div>
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-xs sm:text-sm font-bold text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
          >
            <option value="ALL">Tất cả khối/lớp ({records.length} HS)</option>
            {gradeOptions.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>

          {selectedSlot && (
            <button
              type="button"
              onClick={() => setSelectedSlot(null)}
              className="px-3 py-2 rounded-xl bg-teal-600 text-white text-xs font-black flex items-center gap-1.5 cursor-pointer"
            >
              <span>Đang lọc: {formatSlotLabel(selectedSlot, true)}</span>
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Bảng thống kê ma trận Thứ 2 -> Chủ nhật */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-xs p-4 sm:p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-teal-600" />
            <span>Bảng Thống Kê Số Học Sinh Rảnh Theo Từng Buổi</span>
          </h2>
          <span className="text-xs text-slate-500 font-medium">
            Bấm vào từng ô để lọc danh sách học sinh rảnh buổi đó
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] border-collapse text-center">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="p-2.5 text-left text-xs font-black text-slate-600 uppercase w-32">
                  Buổi
                </th>
                {DAYS_OF_WEEK.map((d) => (
                  <th key={d.key} className="p-2.5 text-xs font-black text-slate-800">
                    {d.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {TIME_PERIODS.map((period) => (
                <tr key={period.key}>
                  <td className="p-2.5 text-left bg-slate-50/70 border-r border-slate-100">
                    <div className="text-xs sm:text-sm font-black text-slate-800">{period.label}</div>
                    <div className="text-[11px] text-slate-500">{period.timeHint}</div>
                  </td>
                  {DAYS_OF_WEEK.map((day) => {
                    const key = makeSlotKey(day.key, period.key);
                    const count = slotCounts[key] || 0;
                    const isSelected = selectedSlot === key;
                    const ratio = count / maxSlotCount;

                    let cellStyle = 'bg-slate-50 text-slate-400 border-slate-200';
                    if (isSelected) {
                      cellStyle = 'bg-indigo-600 text-white border-indigo-600 ring-2 ring-indigo-300 shadow-sm';
                    } else if (count > 0 && ratio >= 0.7) {
                      cellStyle = 'bg-emerald-600 text-white border-emerald-600 shadow-xs';
                    } else if (count > 0 && ratio >= 0.35) {
                      cellStyle = 'bg-teal-100 text-teal-900 border-teal-300';
                    } else if (count > 0) {
                      cellStyle = 'bg-teal-50 text-teal-800 border-teal-200';
                    }

                    return (
                      <td key={key} className="p-1.5">
                        <button
                          type="button"
                          onClick={() => setSelectedSlot((prev) => (prev === key ? null : key))}
                          className={`w-full py-2.5 px-2 rounded-xl border text-xs font-black transition-all cursor-pointer hover:scale-[1.02] ${cellStyle}`}
                        >
                          {count} HS
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Danh sách chi tiết học sinh */}
      <div className="rounded-3xl bg-white border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/60">
          <h2 className="text-sm sm:text-base font-black text-slate-900">
            Danh Sách Chi Tiết ({displayedRecords.length} học sinh)
          </h2>
          {selectedSlot && (
            <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-full border border-indigo-200">
              Đang xem học sinh rảnh: {formatSlotLabel(selectedSlot)}
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-10 flex items-center justify-center gap-2 text-sm font-bold text-teal-700">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>Đang tải danh sách lịch rảnh...</span>
          </div>
        ) : displayedRecords.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="text-sm font-bold text-slate-600">
              {records.length === 0
                ? 'Chưa có học sinh nào gửi lịch rảnh.'
                : 'Không có học sinh nào khớp bộ lọc hiện tại.'}
            </p>
            <p className="text-xs text-slate-500">
              Thầy bấm nút &quot;Copy Tin Nhắn Zalo&quot; ở trên để gửi link cho học sinh điền nhé!
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {displayedRecords.map((rec) => (
              <div
                key={rec.id}
                className="p-4 sm:p-5 hover:bg-slate-50/70 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-2 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm sm:text-base font-black text-slate-900">
                      {rec.full_name}
                    </span>
                    {rec.student_code && (
                      <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 border border-slate-200">
                        {rec.student_code}
                      </span>
                    )}
                    {rec.grade && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                        {rec.grade}
                      </span>
                    )}
                    {rec.class_name && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                        Lớp: {rec.class_name}
                      </span>
                    )}
                    {rec.phone && (
                      <span className="text-xs font-semibold text-slate-600">
                        📞 {rec.phone}
                      </span>
                    )}
                  </div>

                  {/* Các buổi rảnh */}
                  <div className="flex flex-wrap gap-1.5">
                    {(rec.slots || []).length > 0 ? (
                      rec.slots.map((slot) => (
                        <span
                          key={slot}
                          className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                            selectedSlot === slot
                              ? 'bg-indigo-600 text-white border-indigo-600'
                              : 'bg-teal-50 text-teal-800 border-teal-200'
                          }`}
                        >
                          {formatSlotLabel(slot, true)}
                        </span>
                      ))
                    ) : (
                      <span className="text-xs text-slate-400 italic">Không chọn ô buổi</span>
                    )}
                  </div>

                  {/* Giờ cụ thể & ghi chú */}
                  {(rec.custom_hours || rec.note) && (
                    <div className="space-y-1 text-xs sm:text-sm">
                      {rec.custom_hours && (
                        <div className="text-indigo-900 font-bold flex items-start gap-1.5">
                          <Clock className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                          <span>Giờ cụ thể: {rec.custom_hours}</span>
                        </div>
                      )}
                      {rec.note && (
                        <div className="text-slate-600 pl-5">
                          Ghi chú: {rec.note}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between lg:flex-col lg:items-end gap-2 shrink-0">
                  <div className="text-[11px] text-slate-400 font-medium text-right">
                    <div>{rec.source === 'portal' ? 'Từ Cổng HS' : 'Từ Link Zalo'}</div>
                    <div>{new Date(rec.updated_at).toLocaleString('vi-VN')}</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleDelete(rec)}
                    disabled={deletingId === rec.id}
                    className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {deletingId === rec.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                    <span>Xóa</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
