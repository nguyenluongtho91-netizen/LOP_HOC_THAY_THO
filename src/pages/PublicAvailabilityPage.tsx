import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, CalendarClock, CheckCircle2, GraduationCap } from 'lucide-react';
import StudentAvailabilityForm from '@/components/StudentAvailabilityForm';
import { formatSlotLabel, type StudentAvailabilityRecord } from '@/services/studentAvailabilityService';

export default function PublicAvailabilityPage() {
  const navigate = useNavigate();
  const [submittedRecord, setSubmittedRecord] = useState<StudentAvailabilityRecord | null>(null);

  return (
    <div className="min-h-screen bg-gradient-to-b from-teal-50/70 via-white to-indigo-50/40 text-slate-900">
      <header className="bg-white/95 backdrop-blur-md border-b border-teal-100 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div
            onClick={() => navigate('/')}
            className="flex items-center gap-2.5 cursor-pointer min-w-0"
          >
            <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-teal-600 to-indigo-600 text-white flex items-center justify-center shadow-sm shrink-0">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-sm sm:text-base text-teal-900 uppercase tracking-wide truncate">
                Lớp Học Thầy Thọ
              </h1>
              <p className="text-[11px] font-bold text-teal-600 truncate">
                Đăng ký khung giờ rảnh của học sinh
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => navigate('/thi')}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Cổng Học Sinh</span>
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-6">
        <div className="rounded-3xl bg-gradient-to-r from-teal-700 via-teal-600 to-indigo-700 text-white p-5 sm:p-7 shadow-xl">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <CalendarClock className="w-6 h-6 text-amber-300" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                Báo Lịch Rảnh Để Thầy Thọ Xếp Giờ Học
              </h2>
              <p className="text-xs sm:text-sm text-teal-100 leading-relaxed">
                Em điền thông tin ngắn gọn rồi chạm chọn các buổi sáng/chiều/tối mà em có thể đi học (hoặc học online).
                Nếu thay đổi lịch, em mở lại link này sửa và lưu lại là thầy tự động cập nhật!
              </p>
            </div>
          </div>
        </div>

        {submittedRecord && (
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-4 sm:p-5 space-y-2">
            <div className="flex items-center gap-2 text-emerald-800 font-black text-sm sm:text-base">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>
                Đã ghi nhận lịch rảnh của em {submittedRecord.full_name}!
              </span>
            </div>
            <p className="text-xs sm:text-sm text-emerald-700">
              Các buổi đã chọn:{' '}
              <strong>
                {submittedRecord.slots.length > 0
                  ? submittedRecord.slots.map((s) => formatSlotLabel(s, true)).join(', ')
                  : 'Chưa chọn ô'}
              </strong>
              {submittedRecord.custom_hours ? ` • Giờ cụ thể: ${submittedRecord.custom_hours}` : ''}
            </p>
          </div>
        )}

        <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-4 sm:p-7">
          <StudentAvailabilityForm
            mode="public"
            onSaved={(rec) => setSubmittedRecord(rec)}
          />
        </div>
      </main>
    </div>
  );
}
