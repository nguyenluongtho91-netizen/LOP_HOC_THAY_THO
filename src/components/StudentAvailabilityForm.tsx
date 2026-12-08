import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  RotateCcw,
  Save,
  Search,
  Sparkles,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { supabase } from '@/lib/supabase';
import {
  DAYS_OF_WEEK,
  QUICK_HOUR_PRESETS,
  TIME_PERIODS,
  buildAvailabilityKey,
  fetchStudentAvailabilityByIdOrCode,
  formatSlotLabel,
  getSavedPublicAvailabilityId,
  makeSlotKey,
  saveStudentAvailability,
  setSavedPublicAvailabilityId,
  type AvailabilitySlotKey,
  type DayKey,
  type PeriodKey,
  type StudentAvailabilityRecord,
} from '@/services/studentAvailabilityService';

interface StudentAvailabilityFormProps {
  mode: 'portal' | 'public';
  student?: {
    id?: string;
    student_code?: string;
    full_name?: string;
    grade?: string;
    parent_phone?: string;
    zalo?: string;
  } | null;
  enrolledClasses?: Array<{ class_name?: string; name?: string }>;
  onSaved?: (record: StudentAvailabilityRecord) => void;
}

const GRADE_SUGGESTIONS = [
  'Lớp 6',
  'Lớp 7',
  'Lớp 8',
  'Lớp 9',
  'Lớp 10',
  'Lớp 11',
  'Lớp 12',
];

export default function StudentAvailabilityForm({
  mode,
  student,
  enrolledClasses = [],
  onSaved,
}: StudentAvailabilityFormProps) {
  const [recordId, setRecordId] = useState<string>('');
  const [studentId, setStudentId] = useState<string | null>(student?.id || null);
  const [studentCode, setStudentCode] = useState<string>(student?.student_code || '');
  const [fullName, setFullName] = useState<string>(student?.full_name || '');
  const [grade, setGrade] = useState<string>(student?.grade || '');
  const [className, setClassName] = useState<string>('');
  const [phone, setPhone] = useState<string>(student?.zalo || student?.parent_phone || '');
  const [slots, setSlots] = useState<AvailabilitySlotKey[]>([]);
  const [customHours, setCustomHours] = useState<string>('');
  const [note, setNote] = useState<string>('');

  const [isLoadingInitial, setIsLoadingInitial] = useState<boolean>(true);
  const [isLookingUpCode, setIsLookingUpCode] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState<string>('');

  const defaultClassNames = useMemo(
    () =>
      enrolledClasses
        .map((c) => c.class_name || c.name || '')
        .filter(Boolean)
        .join(', '),
    [enrolledClasses]
  );

  // Tự động đồng bộ thông tin và tải lịch đã lưu trước đó
  useEffect(() => {
    let active = true;
    async function loadInitial() {
      setIsLoadingInitial(true);
      try {
        if (mode === 'portal' && student) {
          setStudentId(student.id || null);
          setStudentCode(student.student_code || '');
          setFullName(student.full_name || '');
          setGrade(student.grade || '');
          setClassName(defaultClassNames);
          setPhone(student.zalo || student.parent_phone || '');

          const existing = await fetchStudentAvailabilityByIdOrCode({
            studentCode: student.student_code,
          });
          if (!active) return;
          if (existing) {
            setRecordId(existing.id);
            setSlots(existing.slots || []);
            setCustomHours(existing.custom_hours || '');
            setNote(existing.note || '');
            setLastUpdatedAt(existing.updated_at || null);
            if (existing.class_name) setClassName(existing.class_name);
            if (existing.phone) setPhone(existing.phone);
          } else {
            setRecordId(
              buildAvailabilityKey({
                studentCode: student.student_code,
                fullName: student.full_name,
              })
            );
          }
        } else if (mode === 'public') {
          const savedId = getSavedPublicAvailabilityId();
          if (savedId) {
            const existing = await fetchStudentAvailabilityByIdOrCode({ id: savedId });
            if (!active) return;
            if (existing) {
              setRecordId(existing.id);
              setStudentId(existing.student_id || null);
              setStudentCode(existing.student_code || '');
              setCodeInput(existing.student_code || '');
              setFullName(existing.full_name || '');
              setGrade(existing.grade || '');
              setClassName(existing.class_name || '');
              setPhone(existing.phone || '');
              setSlots(existing.slots || []);
              setCustomHours(existing.custom_hours || '');
              setNote(existing.note || '');
              setLastUpdatedAt(existing.updated_at || null);
            }
          }
        }
      } finally {
        if (active) setIsLoadingInitial(false);
      }
    }

    loadInitial();
    return () => {
      active = false;
    };
  }, [mode, student, defaultClassNames]);

  const toggleSlot = (day: DayKey, period: PeriodKey) => {
    const key = makeSlotKey(day, period);
    setSlots((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const toggleWholePeriod = (period: PeriodKey) => {
    const allForPeriod = DAYS_OF_WEEK.map((d) => makeSlotKey(d.key, period));
    const hasAll = allForPeriod.every((k) => slots.includes(k));
    if (hasAll) {
      setSlots((prev) => prev.filter((k) => !allForPeriod.includes(k)));
    } else {
      setSlots((prev) => Array.from(new Set([...prev, ...allForPeriod])));
    }
  };

  const handleAppendPresetHour = (preset: string) => {
    setCustomHours((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return preset;
      if (trimmed.includes(preset)) return prev;
      return `${trimmed}; ${preset}`;
    });
  };

  const handleLookupStudentCode = async () => {
    const clean = codeInput.trim();
    if (!clean) {
      toast.error('Em hãy nhập Mã học sinh để tìm nhé!');
      return;
    }
    setIsLookingUpCode(true);
    try {
      const { data, error } = await supabase
        .from('students')
        .select('id, student_code, full_name, grade, parent_phone, zalo, status')
        .ilike('student_code', clean)
        .maybeSingle();

      if (error || !data) {
        toast.error('Không tìm thấy Mã học sinh này. Em có thể tự nhập Họ tên bên dưới!');
        return;
      }

      setStudentId(data.id);
      setStudentCode(data.student_code || clean.toUpperCase());
      setFullName(data.full_name || '');
      setGrade(data.grade || '');
      setPhone(data.zalo || data.parent_phone || '');

      const existing = await fetchStudentAvailabilityByIdOrCode({
        studentCode: data.student_code,
      });
      if (existing) {
        setRecordId(existing.id);
        setSlots(existing.slots || []);
        setCustomHours(existing.custom_hours || '');
        setNote(existing.note || '');
        setLastUpdatedAt(existing.updated_at || null);
        if (existing.class_name) setClassName(existing.class_name);
        toast.success(`Đã tải lại lịch rảnh đã gửi của ${data.full_name}!`);
      } else {
        setRecordId(
          buildAvailabilityKey({
            studentCode: data.student_code,
            fullName: data.full_name,
          })
        );
        toast.success(`Xin chào ${data.full_name}! Em chọn các giờ rảnh bên dưới nhé.`);
      }
    } catch {
      toast.error('Không tra cứu được lúc này, em nhập tay giúp thầy nhé.');
    } finally {
      setIsLookingUpCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) {
      toast.error('Em vui lòng nhập Họ và tên!');
      return;
    }
    if (slots.length === 0 && !customHours.trim()) {
      toast.error('Em hãy chọn ít nhất 1 buổi rảnh trên bảng hoặc nhập giờ rảnh cụ thể!');
      return;
    }

    setIsSaving(true);
    try {
      const resolvedId = buildAvailabilityKey({
        existingId: recordId || undefined,
        studentCode: studentCode || undefined,
        fullName,
        phone,
      });

      const result = await saveStudentAvailability({
        id: resolvedId,
        student_id: studentId,
        student_code: studentCode || undefined,
        full_name: fullName,
        grade: grade || undefined,
        class_name: className || defaultClassNames || undefined,
        phone: phone || undefined,
        slots,
        custom_hours: customHours,
        note: note || undefined,
        source: mode === 'portal' ? 'portal' : 'public_link',
      });

      setRecordId(result.record.id);
      setLastUpdatedAt(result.record.updated_at);
      if (mode === 'public') {
        setSavedPublicAvailabilityId(result.record.id);
      }
      onSaved?.(result.record);

      if (result.syncedToCloud) {
        toast.success('Đã gửi lịch rảnh thành công! Thầy Thọ đã nhận được thông tin.', {
          duration: 4000,
        });
      } else {
        toast(
          'Đã lưu trên thiết bị này, nhưng đồng bộ máy chủ đang gặp sự cố. Em thử bấm Lưu lại sau ít phút nhé!',
          { icon: '⚠️', duration: 5000 }
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleClearSelection = () => {
    setSlots([]);
    setCustomHours('');
    setNote('');
  };

  if (isLoadingInitial) {
    return (
      <div className="p-6 rounded-2xl border border-teal-100 bg-white flex items-center justify-center gap-2 text-sm text-teal-700 font-semibold">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>Đang tải lịch rảnh của em...</span>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {/* Trạng thái đã gửi trước đó */}
      {lastUpdatedAt && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs sm:text-sm">
          <div className="flex items-center gap-2 font-bold">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Em đã gửi lịch rảnh cho thầy (cập nhật lúc{' '}
              {new Date(lastUpdatedAt).toLocaleString('vi-VN')}). Em có thể sửa và bấm Lưu lại bất cứ lúc nào!
            </span>
          </div>
          <span className="font-black text-emerald-700 bg-white px-2.5 py-0.5 rounded-full border border-emerald-200">
            {slots.length} buổi đã chọn
          </span>
        </div>
      )}

      {/* Tra cứu nhanh theo Mã HS (khi ở link công khai) */}
      {mode === 'public' && (
        <div className="p-4 rounded-2xl bg-teal-50/70 border border-teal-200 space-y-2.5">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-teal-800">
            Đã có Mã học sinh? (Không bắt buộc — nhập để tự điền thông tin)
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value)}
              placeholder="Ví dụ: HS001 hoặc 2K9..."
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-teal-200 bg-white text-sm font-medium focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
            <button
              type="button"
              onClick={handleLookupStudentCode}
              disabled={isLookingUpCode}
              className="px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
            >
              {isLookingUpCode ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4" />
              )}
              <span>Tìm mã</span>
            </button>
          </div>
        </div>
      )}

      {/* Thông tin học sinh */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sm:col-span-2 lg:col-span-1">
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Họ và tên <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            readOnly={mode === 'portal' && Boolean(student?.full_name)}
            placeholder="Nguyễn Văn A"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 read-only:bg-slate-50"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Khối / Lớp hiện tại
          </label>
          <input
            type="text"
            list="student-grade-suggestions"
            value={grade}
            onChange={(e) => setGrade(e.target.value)}
            placeholder="Ví dụ: Lớp 8, 10A1..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
          <datalist id="student-grade-suggestions">
            {GRADE_SUGGESTIONS.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Lớp thầy Thọ (nếu đang học)
          </label>
          <input
            type="text"
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder="Ví dụ: Hóa 8A, Toán 9..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            SĐT / Zalo liên hệ
          </label>
          <input
            type="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder="09xx xxx xxx"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>
      </div>

      {/* Bảng tích chọn Thứ 2 -> Chủ nhật x Sáng / Chiều / Tối */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-teal-600" />
              <span>1. Chạm để chọn các buổi em rảnh (Thứ 2 → Chủ nhật)</span>
            </h4>
            <p className="text-xs text-slate-500">
              Chạm vào ô nào ô đó chuyển sang màu xanh là được. Có thể chọn nhiều buổi trong tuần.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClearSelection}
            className="text-xs font-bold text-slate-500 hover:text-rose-600 flex items-center gap-1 px-2.5 py-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Chọn lại</span>
          </button>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full min-w-[540px] border-collapse text-center">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="p-2.5 sm:p-3 text-left text-xs font-black text-slate-600 uppercase tracking-wider w-32">
                  Buổi / Thứ
                </th>
                {DAYS_OF_WEEK.map((day) => (
                  <th
                    key={day.key}
                    className="p-2 sm:p-3 text-xs font-black text-slate-800"
                  >
                    <span className="hidden sm:inline">{day.label}</span>
                    <span className="sm:hidden">{day.shortLabel}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {TIME_PERIODS.map((period) => {
                const allSelected = DAYS_OF_WEEK.every((d) =>
                  slots.includes(makeSlotKey(d.key, period.key))
                );
                return (
                  <tr key={period.key} className="hover:bg-slate-50/40">
                    <td className="p-2.5 sm:p-3 text-left align-middle bg-slate-50/60 border-r border-slate-100">
                      <button
                        type="button"
                        onClick={() => toggleWholePeriod(period.key)}
                        className="text-left group cursor-pointer w-full"
                        title={`Bấm để chọn/bỏ chọn tất cả buổi ${period.label}`}
                      >
                        <div className="text-xs sm:text-sm font-black text-slate-800 group-hover:text-teal-700 flex items-center gap-1.5">
                          <span>{period.label}</span>
                          {allSelected && (
                            <span className="text-[10px] text-teal-700 bg-teal-100 px-1.5 py-0.5 rounded">
                              Cả tuần
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] sm:text-[11px] text-slate-500 font-medium">
                          {period.timeHint}
                        </div>
                      </button>
                    </td>

                    {DAYS_OF_WEEK.map((day) => {
                      const slotKey = makeSlotKey(day.key, period.key);
                      const active = slots.includes(slotKey);
                      return (
                        <td key={slotKey} className="p-1.5 sm:p-2">
                          <button
                            type="button"
                            onClick={() => toggleSlot(day.key, period.key)}
                            aria-pressed={active}
                            className={`w-full py-2.5 sm:py-3 px-1 rounded-xl border-2 text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1 select-none active:scale-95 ${
                              active
                                ? 'bg-teal-600 border-teal-600 text-white shadow-sm shadow-teal-600/25'
                                : 'bg-white border-slate-200 text-slate-400 hover:border-teal-300 hover:text-teal-700 hover:bg-teal-50/40'
                            }`}
                          >
                            {active ? (
                              <>
                                <Check className="w-3.5 h-3.5 shrink-0" />
                                <span className="hidden md:inline">Rảnh</span>
                              </>
                            ) : (
                              <span>—</span>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Tóm tắt nhanh các ô đã chọn */}
        {slots.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-xs font-bold text-slate-600 mr-1">Đã chọn:</span>
            {slots.map((slot) => (
              <span
                key={slot}
                className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full bg-teal-50 text-teal-800 border border-teal-200"
              >
                {formatSlotLabel(slot, true)}
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Giờ rảnh cụ thể + Ghi chú */}
      <div className="space-y-3 p-4 rounded-2xl bg-slate-50 border border-slate-200">
        <div>
          <label className="block text-xs sm:text-sm font-black text-slate-900 mb-1 flex items-center gap-1.5">
            <Clock className="w-4 h-4 text-indigo-600" />
            <span>2. Giờ rảnh cụ thể (ghi rõ để thầy xếp lớp chuẩn nhất)</span>
          </label>
          <p className="text-xs text-slate-500 mb-2">
            Bấm nhanh các khung giờ gợi ý bên dưới hoặc tự gõ giờ em học được (ví dụ: &quot;T2, T4 tối 17h30–19h00; CN sáng 8h–10h&quot;).
          </p>

          <div className="flex flex-wrap gap-1.5 mb-2.5">
            {QUICK_HOUR_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleAppendPresetHour(preset)}
                className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
              >
                + {preset}
              </button>
            ))}
          </div>

          <input
            type="text"
            value={customHours}
            onChange={(e) => setCustomHours(e.target.value)}
            placeholder="Ví dụ: Tối Thứ 2, Thứ 4, Thứ 6 từ 17h30 - 19h00; Chủ nhật rảnh cả sáng"
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 mb-1">
            Ghi chú thêm cho thầy (lịch học chính khóa / môn muốn học / lịch bận cố định)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ví dụ: Em bận học thêm Tiếng Anh tối Thứ 3 và Thứ 5 từ 18h-19h30..."
            className="w-full px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500 resize-none"
          />
        </div>
      </div>

      {/* Nút Lưu */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="text-xs text-slate-500 flex items-center gap-1.5">
          <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
          <span>Thông tin này sẽ gửi trực tiếp lên bảng quản lý của Thầy Thọ.</span>
        </div>

        <button
          type="submit"
          disabled={isSaving}
          className="px-6 py-3 rounded-2xl bg-gradient-to-r from-teal-600 to-indigo-600 hover:from-teal-500 hover:to-indigo-500 disabled:opacity-60 text-white font-black text-sm shadow-lg shadow-teal-600/20 flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-95"
        >
          {isSaving ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Đang gửi cho thầy...</span>
            </>
          ) : (
            <>
              <Save className="w-4 h-4" />
              <span>{lastUpdatedAt ? 'Cập Nhật Lịch Rảnh' : 'Gửi Lịch Rảnh Cho Thầy'}</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
