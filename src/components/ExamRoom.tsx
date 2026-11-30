// @ts-nocheck
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Room, Exam, StudentInfo, Submission, Question, QuestionOption } from '../types';
import { ensureSignedIn, createSubmission, submitExam, saveAnswersProgress } from '../services/submissionService';
import { getTabDetectionService } from '../services/tabDetectionService';
import { useExamSession, generateSessionId } from '../services/sessionService';
import MathText from './MathText';
import EssayQuestionInput from './EssayQuestionInput';
import { hasEssayAnswer } from '../services/essayGradingService';

import { List, CheckCircle2, Type, FileEdit, Check as CheckIcon, X as XIcon, Loader2, AlertTriangle } from 'lucide-react';
import { normalizeExamData, cleanQuestionText } from '../services/examNormalizer';
import { isPracticeExam, getExamCategory, getCategoryMeta } from '../utils/practiceExamHelper';

// ─── Seeded shuffle (Fisher-Yates với seed đơn giản) ─────────────────────────
function mulberry32(seed: number) {
  return function () {
    seed |= 0; seed = seed + 0x6D2B79F5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], seed: number): T[] {
  const a = [...arr];
  const rand = mulberry32(seed);
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function strToSeed(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = (h * 0x01000193) >>> 0;
  }
  return h;
}

export function parseTFAnswer(answer?: string): Record<string, 'T' | 'F'> {
  const map: Record<string, 'T' | 'F'> = {};
  if (!answer || !answer.trim()) return map;
  try {
    const parsed = JSON.parse(answer);
    if (typeof parsed === 'object' && parsed !== null) {
      for (const [key, val] of Object.entries(parsed)) {
        map[key.toLowerCase()] = val === true ? 'T' : 'F';
      }
      return map;
    }
  } catch {}
  for (const part of answer.split(',').map((s) => s.trim()).filter(Boolean)) {
    if (part.includes(':')) {
      const [letter, val] = part.split(':');
      if (letter && (val === 'T' || val === 'F')) {
        map[letter.toLowerCase()] = val as 'T' | 'F';
      }
    } else {
      if (part) map[part.toLowerCase()] = 'T';
    }
  }
  return map;
}

export function serializeTFAnswer(map: Record<string, 'T' | 'F'>): string {
  return Object.entries(map)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([letter, val]) => `${letter}:${val}`)
    .join(',');
}

export function isTFFullyAnswered(answer: string | undefined, options: Array<any>): boolean {
  if (!answer || !options || options.length === 0) return false;
  const map = parseTFAnswer(answer);
  return options.every((opt) => {
    const key = (opt.letter || opt.id || '').toLowerCase();
    return key ? map[key] !== undefined : false;
  });
}

// ─────────────────────────────────────────────────────────────────────────────

interface ExamRoomProps {
  room: Room;
  exam: Exam;
  student: StudentInfo;
  existingSubmissionId?: string;
  initialAnswers?: Record<number, string>;
  onSubmitted: (submission: Submission) => void;
  onExit: () => void;
}

const ExamRoom: React.FC<ExamRoomProps> = ({ room, exam, student, existingSubmissionId, initialAnswers, onSubmitted, onExit }) => {
  // ✅ Chuẩn hóa triệt để cấu trúc đề thi để không bao giờ bị rỗng hay thiếu trường
  const safeExam = useMemo(() => normalizeExamData(exam), [exam]);

  const [submissionId, setSubmissionId] = useState<string | null>(existingSubmissionId || null);
  const [userAnswers, setUserAnswers] = useState<{ [key: number]: string }>(initialAnswers || {});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showConfirmSubmit, setShowConfirmSubmit] = useState(false);

  const [tabSwitchCount, setTabSwitchCount] = useState(0);
  const [tabSwitchWarnings, setTabSwitchWarnings] = useState<Date[]>([]);
  const [showTabWarning, setShowTabWarning] = useState(false);
  const [violationNotice, setViolationNotice] = useState<{ isOpen: boolean; reason: string; count: number } | null>(null);
  const [pendingSubmissionResult, setPendingSubmissionResult] = useState<any | null>(null);

  const [mySessionId] = useState<string>(() => generateSessionId());
  const [isKicked, setIsKicked] = useState(false);
  const [kickedByDevice, setKickedByDevice] = useState('');

  const limit = room.timeLimit || (room as any).time_limit || 45;
  const closesAtStr = (room as any).closes_at || room.closesAt;
  const closesAtMs = closesAtStr ? new Date(closesAtStr).getTime() : null;

  // ✅ FIX: Chỉ xáo phương án khi phòng BẬT xáo trộn (settings.shuffle === true).
  // Trước đây QuestionCard luôn xáo phương án A/B/C/D bất kể cài đặt phòng,
  // khiến phòng "không xáo" vẫn bị đảo vị trí đáp án.
  const shuffleEnabled = (room as any).settings?.shuffle === true;

  const [timeLeft, setTimeLeft] = useState(() => {
    if (closesAtMs) return Math.max(0, Math.floor((closesAtMs - Date.now()) / 1000));
    return limit * 60;
  });

  const isSubmittingRef = useRef(false);

  const handleSubmit = useCallback(async (force = false, auto = false, autoReason?: string, countViolations?: number) => {
    if (!force && !showConfirmSubmit) { setShowConfirmSubmit(true); return; }
    if (!safeExam || !submissionId || isSubmittingRef.current) return;

    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setShowConfirmSubmit(false);

    // FIX: Convert Date[] sang ISO string[] truoc khi gui Supabase
    // (Date object khong serialize dung vao JSONB -> co the gay treo request)
    const safeWarnings = (tabSwitchWarnings || []).map((d: any) =>
      d instanceof Date ? d.toISOString() : String(d)
    );

    // FIX: Timeout 20s -- neu Supabase khong phan hoi, tu mo khoa nut
    const TIMEOUT_MS = 20_000;
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('TIMEOUT')), TIMEOUT_MS)
    );

    try {
      const isViolation = Boolean(autoReason && (autoReason.includes('tab') || autoReason.includes('vi phạm')));
      const effectiveCount = countViolations ?? tabSwitchCount;

      const submission = await Promise.race([
        submitExam(submissionId, userAnswers, safeExam, {
          tabSwitchCount: effectiveCount,
          tabSwitchWarnings: safeWarnings as any,
          autoSubmitted: auto,
          duration: (limit * 60) - timeLeft
        }),
        timeoutPromise
      ]);

      if (submission) {
        const breakdown = submission.score_breakdown || {};
        const totalCorrect =
          (breakdown.multipleChoice?.correct || 0) +
          (breakdown.trueFalse?.correct || 0) +
          (breakdown.shortAnswer?.correct || 0);

        const formatted = {
          ...submission,
          student,
          percentage: breakdown.percentage || 0,
          totalScore: submission.score || breakdown.totalScore || 0,
          correctCount: totalCorrect,
          wrongCount: (safeExam.questions?.length || 0) - totalCorrect,
          totalQuestions: safeExam.questions?.length || 0,
          scoreBreakdown: breakdown,
          answers: submission.answers,
          autoSubmitted: auto,
          autoSubmittedReason: autoReason || (auto ? 'Hết giờ làm bài' : undefined),
          isViolationSubmit: isViolation,
          tabSwitchCount: effectiveCount
        };

        if (isViolation) {
          // Lưu kết quả để học sinh đọc lý do trên popup và bấm xem kết quả
          setPendingSubmissionResult(formatted);
        } else {
          onSubmitted(formatted);
        }
      } else {
        console.warn('submitExam returned null');
        alert('Không thể nộp bài. Vui lòng thử lại.');
      }
    } catch (err: any) {
      console.error('Submit error:', err);
      if (err?.message === 'TIMEOUT') {
        alert('Kết nối chậm! Bài làm có thể đã được lưu.\nHãy bấm "Nộp bài" lại để kiểm tra.');
      } else {
        const msg = err?.message || err?.code || JSON.stringify(err);
        alert('Lỗi nộp bài: ' + msg + '\nVui lòng thử lại.');
      }
    } finally {
      // LUON mo khoa nut du thanh cong hay that bai
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [safeExam, submissionId, userAnswers, tabSwitchCount, tabSwitchWarnings, timeLeft, limit, student, onSubmitted, showConfirmSubmit]);

  const { reportTabSwitch, reportViolation, updateProgress, submitSession } = useExamSession({
    roomId: room.id, studentId: student.id, studentName: student.name,
    sessionId: mySessionId, className: student.className, totalQuestions: exam?.questions?.length ?? 0,
    onKicked: (deviceInfo) => { setKickedByDevice(deviceInfo); setIsKicked(true); },
  });

  useEffect(() => {
    if (existingSubmissionId) return;
    const init = async () => {
      try {
        await ensureSignedIn();
        const newId = await createSubmission({ roomId: room.id, roomCode: room.code, examId: exam.id, student });
        setSubmissionId(newId);
      } catch (err) { console.error('Error creating submission:', err); }
    };
    init();
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setTimeLeft((p) => {
        if (p <= 1) { submitSession(); void handleSubmit(true, true, 'Hết giờ làm bài'); return 0; }
        return p - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    // Tất cả các phòng thi đều có giám sát và cảnh báo chuyển tab
    if ((room as any).settings?.antiCheat === false) return;

    // ✅ BỎ QUA GIÁM SÁT CHO GIÁO VIÊN / THÍ SINH TỰ DO (THẦY THỌ)
    try {
      const cs = JSON.parse(localStorage.getItem('current_student') || '{}');
      const code = String(cs?.student_code || '').toUpperCase().trim();
      const isFreeCandidate = code === 'THAYTHO' || code === 'TUDO' || cs?.grade === 'Thí Sinh Tự Do';
      const isTeacherUser = isFreeCandidate ||
        localStorage.getItem('is_teacher_mode') === 'true' ||
        localStorage.getItem('hoa12_teacher_authenticated') === 'true' ||
        localStorage.getItem('role') === 'teacher' ||
        localStorage.getItem('role') === 'admin';
      if (isTeacherUser) return; // Giáo viên không bị giám sát chuyển tab
    } catch {}

    const tabService = getTabDetectionService();
    tabService.start({
      maxSwitches: 3,
      onTabSwitch: (count: number, warnings: Date[]) => {
        setTabSwitchCount(count); setTabSwitchWarnings(warnings);
        if (count <= 3) {
          setShowTabWarning(true);
        }
        reportTabSwitch();
      },
      onAutoSubmit: () => {
        const stats = getTabDetectionService().getStats();
        const count = stats.switchCount || 4;
        const reason = `Chuyển tab hoặc rời màn hình làm bài quá 3 lần (${count} lần vi phạm)`;
        setTabSwitchCount(count);
        setShowTabWarning(false);
        setViolationNotice({
          isOpen: true,
          reason,
          count
        });
        reportViolation({ type: 'auto_submit', timestamp: new Date().toISOString(), detail: reason });
        submitSession(); 
        void handleSubmit(true, true, reason, count);
      }
    });
    return () => tabService.stop();
  }, []);

  // Tự động lưu tiến trình làm bài có debounce (2 giây)
  useEffect(() => {
    if (!submissionId || isSubmitting) return;

    const timer = setTimeout(() => {
      void saveAnswersProgress(submissionId, userAnswers);
    }, 2000);

    return () => clearTimeout(timer);
  }, [userAnswers, submissionId, isSubmitting]);

  const formatMMSS = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`;
  const formatTimeHuman = (s: number): { line1: string; line2?: string } => {
    if (s <= 0) return { line1: '0:00' };
    const days = Math.floor(s / 86400); const hours = Math.floor((s % 86400) / 3600);
    const mins = Math.floor((s % 3600) / 60); const secs = s % 60;
    if (days >= 1) return { line1: `${days} ngày ${hours}h`, line2: `${mins}p ${secs.toString().padStart(2, '0')}s` };
    if (hours >= 1) return { line1: `${hours}h ${mins.toString().padStart(2, '0')}m`, line2: `${secs.toString().padStart(2, '0')}s` };
    return { line1: `${mins}:${secs.toString().padStart(2, '0')}` };
  };

  const handleAnswerChange = (qNum: number, ans: string) => setUserAnswers((prev) => ({ ...prev, [qNum]: ans }));

  const shuffleSeed = useMemo(() => strToSeed(`${student.id}|${room.id}|${submissionId ?? 'init'}`), [student.id, room.id, submissionId]);

  const groupedQuestions = useMemo(() => {
    const questions = safeExam?.questions || [];
    if (questions.length === 0) return [];
    const groups: any[] = [];
    
    const mc = questions.filter(q => !q.type || q.type === 'multiple_choice');
    const tf = questions.filter(q => q.type === 'true_false');
    const sa = questions.filter(q => q.type === 'short_answer');
    const wr = questions.filter(q => q.type === 'writing');

    // Numbering resets per section (Câu 1..N)
    if (mc.length > 0) {
      groups.push({ part: 1, title: 'PHẦN 1. TRẮC NGHIỆM', desc: 'Chọn một phương án đúng A, B, C hoặc D',
        questions: mc.map((q, idx) => ({ q, displayNum: (q.number % 100) || (idx + 1) }))
      });
    }
    if (tf.length > 0) {
      groups.push({ part: 2, title: 'PHẦN 2. ĐÚNG SAI', desc: 'Chọn Đúng hoặc Sai cho mỗi mệnh đề',
        questions: tf.map((q, idx) => ({ q, displayNum: (q.number % 100) || (idx + 1) }))
      });
    }
    if (sa.length > 0) {
      groups.push({ part: 3, title: 'PHẦN 3. TRẢ LỜI NGẮN', desc: 'Điền đáp án số vào ô trống',
        questions: sa.map((q, idx) => ({ q, displayNum: (q.number % 100) || (idx + 1) }))
      });
    }
    if (wr.length > 0) {
      groups.push({ part: 4, title: 'PHẦN 4. TỰ LUẬN', desc: 'Viết bài giải chi tiết, đính kèm ảnh chụp',
        questions: wr.map((q, idx) => ({ q, displayNum: (q.number % 100) || (idx + 1) }))
      });
    }

    // Nếu còn câu hỏi nào chưa vào 4 nhóm trên
    const mappedIds = new Set([
      ...mc.map(q => q.id || q.number),
      ...tf.map(q => q.id || q.number),
      ...sa.map(q => q.id || q.number),
      ...wr.map(q => q.id || q.number)
    ]);
    const others = questions.filter(q => !mappedIds.has(q.id || q.number));
    if (others.length > 0) {
      if (groups.length > 0) {
        groups[0].questions.push(...others.map((q, idx) => ({ q, displayNum: (q.number % 100) || (groups[0].questions.length + idx + 1) })));
      } else {
        groups.push({
          part: 1,
          title: 'PHẦN 1. TRẮC NGHIỆM',
          desc: 'Chọn một phương án đúng A, B, C hoặc D',
          questions: others.map((q, idx) => ({ q, displayNum: (q.number % 100) || (idx + 1) }))
        });
      }
    }

    // ĐẢM BẢO TUYỆT ĐỐI: NẾU VẪN CHƯA CÓ NHÓM NÀO THÌ TỰ ĐỘNG TẠO NHÓM HIỂN THỊ
    if (groups.length === 0 && questions.length > 0) {
      groups.push({
        part: 1,
        title: 'DANH SÁCH CÂU HỎI',
        desc: 'Chọn một phương án đúng cho mỗi câu hỏi',
        questions: questions.map((q, idx) => ({ q, displayNum: q.number || (idx + 1) }))
      });
    }

    return groups;
  }, [safeExam]);

  const answeredCount = useMemo(() => {
    if (!safeExam?.questions) return 0;
    return safeExam.questions.filter((q) => {
      const qNum = q.number !== undefined ? q.number : 1;
      const ans = userAnswers[qNum];
      if (!ans) return false;
      const qType = q.type || 'multiple_choice';
      if (qType === 'true_false') return isTFFullyAnswered(ans, q.options || []);
      return true;
    }).length;
  }, [safeExam, userAnswers]);

  useEffect(() => { updateProgress(answeredCount, timeLeft); }, [answeredCount, timeLeft, updateProgress]);

  const totalQuestions = safeExam?.questions?.length || 0;
  const progress = totalQuestions > 0 ? (answeredCount / totalQuestions) * 100 : 0;

  // Danh sách toàn bộ câu hỏi phục vụ bảng nhảy nhanh (Question Palette)
  const allQuestionItems = useMemo(() => {
    if (!safeExam?.questions) return [];
    return safeExam.questions.map((q, idx) => {
      const qNum = q.number !== undefined ? q.number : (idx + 1);
      const ans = userAnswers[qNum];
      const qType = q.type || 'multiple_choice';
      const isAnswered = qType === 'true_false' 
        ? isTFFullyAnswered(ans, q.options || []) 
        : qType === 'writing' 
          ? hasEssayAnswer(ans) 
          : !!ans;
      return { qNum, isAnswered };
    });
  }, [safeExam, userAnswers]);

  const [showPalette, setShowPalette] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen?.();
        setIsFullscreen(false);
      }
    } catch (e) {
      console.warn(e);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 selection:bg-teal-200">

      {isKicked && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="bg-white rounded-2xl p-8 max-w-md w-full text-center shadow-2xl animate-bounce">
            <div className="w-24 h-24 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-5 text-5xl">📱</div>
            <h2 className="text-2xl font-bold text-red-700 mb-3">Phiên thi bị ngắt!</h2>
            <p className="text-gray-600 mb-2">Tài khoản đăng nhập trên thiết bị khác:</p>
            <div className="px-4 py-3 bg-gray-100 rounded-xl mb-4 font-semibold">{kickedByDevice}</div>
            <button onClick={onExit} className="w-full py-3 rounded-xl font-bold text-white bg-red-600">Thoát</button>
          </div>
        </div>
      )}

      {/* ─── Sticky Header (Siêu gọn, tối ưu 100% diện tích cho Điện thoại & Máy tính) ─── */}
      <div className="sticky top-0 z-40 bg-teal-800/95 backdrop-blur-md text-white shadow-md border-b border-teal-700/60">
        <div className="w-full max-w-7xl mx-auto px-2.5 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2">
          {/* Cột trái: Thí sinh & Phòng */}
          <div className="flex items-center gap-2 min-w-0">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-teal-600 border border-teal-400/40 flex items-center justify-center font-black text-xs sm:text-sm text-white shrink-0 shadow-xs">
              {(student?.name || 'HS').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-xs sm:text-sm text-white truncate max-w-[100px] sm:max-w-[180px] leading-tight">
                {student?.name || 'Học sinh'}
              </p>
              <p className="text-[10px] sm:text-xs text-teal-200 truncate">
                Mã: <span className="font-mono font-bold text-white">{room.code}</span>
              </p>
            </div>
          </div>

          {/* Cột giữa: Bảng câu hỏi & Phóng to */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setShowPalette(true)}
              className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-teal-700/80 hover:bg-teal-600 border border-teal-500/40 text-xs sm:text-sm font-bold flex items-center gap-1.5 transition active:scale-95 shadow-xs cursor-pointer"
              title="Bấm để mở danh sách câu hỏi và nhảy nhanh"
            >
              <List className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-teal-200" />
              <span>{answeredCount}/{totalQuestions} câu</span>
              <span className="hidden md:inline-block text-[11px] text-teal-300 font-normal">({Math.round(progress)}%)</span>
            </button>

            {/* Nút Phóng to toàn màn hình */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="px-2.5 py-1.5 rounded-xl bg-teal-700/60 hover:bg-teal-600 border border-teal-500/30 text-xs font-semibold hidden lg:flex items-center gap-1 transition cursor-pointer"
              title={isFullscreen ? "Thu nhỏ màn hình" : "Phóng to toàn màn hình"}
            >
              <span>{isFullscreen ? '⤓ Thu nhỏ' : '⤢ Toàn màn hình'}</span>
            </button>
          </div>

          {/* Cột phải: Đồng hồ đếm ngược & Nút nộp bài */}
          <div className="flex items-center gap-2 shrink-0">
            <div className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-xl text-center font-mono font-black text-xs sm:text-sm md:text-base border transition-all ${
              timeLeft < 300 ? 'bg-red-500 text-white border-red-400 animate-pulse' : 'bg-teal-900/80 text-teal-100 border-teal-600/50'
            }`}>
              ⏱ {formatTimeHuman(timeLeft).line1}
            </div>

            <button
              onClick={() => { if (!isSubmitting) setShowConfirmSubmit(true); }}
              disabled={isSubmitting || !submissionId}
              className={`px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl font-black text-xs sm:text-sm text-white shadow-md transition active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                isSubmitting ? 'bg-gray-400 cursor-not-allowed' : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600'
              }`}
            >
              {isSubmitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />
                  <span className="hidden sm:inline">Đang nộp...</span>
                </>
              ) : (
                <>
                  <span>📤</span>
                  <span>Nộp bài</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* ─── POPUP BẢNG CÂU HỎI (NHẢY NHANH TỚI CÂU BẤT KỲ) ─── */}
      {showPalette && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl shadow-2xl border border-gray-200 max-w-xl w-full p-4 sm:p-6 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b pb-3 mb-4">
              <div>
                <h3 className="text-base sm:text-lg font-black text-gray-800 flex items-center gap-2">
                  <span>📋 Bảng câu hỏi</span>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-teal-100 text-teal-800 font-bold">
                    Đã làm {answeredCount}/{totalQuestions} câu
                  </span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">Bấm vào số câu để cuộn nhanh đến câu hỏi đó</p>
              </div>
              <button
                onClick={() => setShowPalette(false)}
                className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center font-bold transition cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-[60vh] overflow-y-auto p-1">
              {allQuestionItems.map(({ qNum, isAnswered }) => (
                <button
                  key={qNum}
                  type="button"
                  onClick={() => {
                    setShowPalette(false);
                    const el = document.getElementById(`exam_q_${qNum}`);
                    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  }}
                  className={`h-11 rounded-xl text-xs sm:text-sm font-black transition-all flex flex-col items-center justify-center border-2 cursor-pointer ${
                    isAnswered
                      ? 'bg-teal-500 text-white border-teal-600 shadow-xs'
                      : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'
                  }`}
                >
                  <span>Câu {qNum}</span>
                  <span className="text-[10px] font-normal leading-none opacity-80">
                    {isAnswered ? '✓ Xong' : 'Chưa'}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t flex justify-end">
              <button
                onClick={() => setShowPalette(false)}
                className="px-5 py-2.5 rounded-xl bg-teal-600 text-white font-bold text-xs sm:text-sm hover:bg-teal-700 transition cursor-pointer"
              >
                Đóng bảng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Quick Jump button for Mobile */}
      <button
        type="button"
        onClick={() => setShowPalette(true)}
        className="fixed bottom-5 right-5 z-40 sm:hidden flex items-center gap-1.5 px-3.5 py-2.5 rounded-full bg-teal-600 hover:bg-teal-700 active:scale-95 text-white font-black text-xs shadow-xl border-2 border-white/60 cursor-pointer"
      >
        <List className="w-4 h-4" />
        <span>{answeredCount}/{totalQuestions} câu</span>
      </button>

      {/* 🚨 Popup Cảnh báo chuyển tab kèm còi báo động (Lần 1, 2, 3) */}
      {showTabWarning && !violationNotice?.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-150">
          <div className="bg-white rounded-3xl shadow-2xl border-4 border-red-500 max-w-md w-full p-6 text-center animate-in zoom-in-95 duration-150">
            <div className="w-16 h-16 mx-auto mb-3 bg-red-100 text-red-600 rounded-full flex items-center justify-center text-3xl animate-bounce">
              🚨
            </div>
            <h3 className="text-xl font-black text-red-600 uppercase tracking-wide mb-2">
              Cảnh báo rời phòng thi! ({tabSwitchCount}/3)
            </h3>
            <div className="text-gray-700 text-sm leading-relaxed mb-4">
              {tabSwitchCount >= 3 ? (
                <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-red-700 font-bold">
                  ⚠️ ĐÂY LÀ LẦN CẢNH BÁO THỨ 3 (LẦN CUỐI CÙNG)!<br />
                  Nếu bạn rời phòng thi thêm 1 lần nữa, bài thi sẽ <u>TỰ ĐỘNG THU VÀ NỘP NGAY LẬP TỨC</u>!
                </div>
              ) : (
                <p>
                  Hệ thống phát hiện bạn vừa chuyển tab hoặc rời màn hình làm bài! Hệ thống đã ghi nhận vi phạm và phát còi cảnh báo. <strong className="text-red-600">Quá 3 lần bài thi sẽ tự động bị thu và nộp!</strong>
                </p>
              )}
            </div>
            
            {/* Thanh tiến trình vi phạm 3 nấc */}
            <div className="flex items-center justify-center gap-2 mb-5">
              {[1, 2, 3].map((step) => (
                <div
                  key={step}
                  className={`flex-1 h-3 rounded-full transition-all duration-300 ${
                    step <= tabSwitchCount ? 'bg-red-500 shadow-sm' : 'bg-gray-200'
                  }`}
                />
              ))}
            </div>

            <button
              onClick={() => setShowTabWarning(false)}
              className="w-full py-3.5 bg-red-600 hover:bg-red-700 active:scale-95 text-white font-bold rounded-xl shadow-lg shadow-red-500/30 transition text-sm cursor-pointer"
            >
              Tôi đã hiểu, tiếp tục làm bài
            </button>
          </div>
        </div>
      )}

      {/* 🚨 Popup THU BÀI DO VI PHẠM QUY CHẾ VÀ NÓI RÕ LÝ DO */}
      {violationNotice?.isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl shadow-2xl border-4 border-rose-600 max-w-lg w-full p-6 sm:p-8 text-center animate-in zoom-in-95 duration-200">
            <div className="w-20 h-20 mx-auto mb-4 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center text-4xl shadow-inner animate-bounce">
              🚨
            </div>
            
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 text-white font-black text-xs uppercase tracking-wider mb-3">
              Quy chế phòng thi Thầy Thọ
            </div>

            <h3 className="text-2xl font-black text-rose-600 uppercase tracking-tight mb-2">
              HỆ THỐNG ĐÃ THU BÀI THI CỦA BẠN!
            </h3>

            <div className="p-4 bg-rose-50 rounded-2xl border border-rose-200 text-left my-4 space-y-2">
              <div className="font-extrabold text-rose-950 text-sm flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                <span>LÝ DO THU BÀI:</span>
              </div>
              <p className="text-sm text-rose-900 font-bold leading-relaxed">
                {violationNotice.reason}
              </p>
              <div className="text-xs text-rose-800 leading-relaxed pt-2 border-t border-rose-200/80 space-y-1">
                <p>• Bạn đã vượt quá giới hạn <strong>3 lần</strong> rời khỏi màn hình hoặc chuyển tab.</p>
                <p>• Hệ thống đã tự động dừng bài làm, khóa phòng thi và thu lại toàn bộ các câu bạn đã tích để chấm điểm.</p>
                <p>• Mọi mốc thời gian vi phạm đã được ghi nhận trong biên bản gửi cho Thầy giáo.</p>
              </div>
            </div>

            <button
              onClick={() => {
                if (pendingSubmissionResult) {
                  onSubmitted(pendingSubmissionResult);
                } else {
                  setIsSubmitting(true);
                }
              }}
              disabled={!pendingSubmissionResult}
              className="w-full py-4 bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-700 hover:to-red-700 disabled:opacity-60 text-white font-black text-sm uppercase tracking-wider rounded-2xl shadow-xl shadow-rose-600/30 transition cursor-pointer flex items-center justify-center gap-2"
            >
              {pendingSubmissionResult ? (
                <>
                  <span>Xem kết quả bài thi</span>
                  <span>→</span>
                </>
              ) : (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Đang tổng hợp điểm và thu bài...</span>
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* ─── Main Content (Rộng tràn màn hình trên cả Điện thoại & Máy tính) ─── */}
      <div className="w-full max-w-7xl mx-auto px-2 sm:px-4 md:px-6 py-4 sm:py-6">
        <div className="bg-white rounded-2xl sm:rounded-3xl shadow-md overflow-hidden mb-5 sm:mb-6 border border-teal-100">
          <div className="px-4 sm:px-6 py-4 sm:py-5 text-center bg-gradient-to-r from-teal-600 to-teal-800">
            <h1 className="text-lg sm:text-2xl font-black text-white">{exam?.title || 'Đề thi'}</h1>
            <div className="flex items-center justify-center gap-2 mt-2 flex-wrap">
              {((room as any)?.settings?.shuffle || (room as any)?.examCode) && (
                <span className="px-3 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-black tracking-widest border border-white/30 uppercase shadow-xs">
                  🏷️ MÃ ĐỀ: {(room as any)?.examCode || (room as any)?.settings?.examCode || '101'}
                </span>
              )}
              <span className="px-3 py-0.5 rounded-full bg-white/20 backdrop-blur-md text-white text-xs font-black border border-white/30 flex items-center gap-1.5 shadow-xs uppercase tracking-wide">
                {getCategoryMeta(getExamCategory(room)).antiCheatNotice}
              </span>
            </div>
          </div>
        </div>

        <div className="space-y-6 sm:space-y-8">
          {groupedQuestions.map((group) => {
            // ✅ Phân tách màu nền rõ ràng cho từng phần (Title)
            const partColors = {
              1: 'bg-gradient-to-r from-blue-600 to-indigo-700 border-blue-400',
              2: 'bg-gradient-to-r from-teal-600 to-emerald-700 border-teal-400',
              3: 'bg-gradient-to-r from-amber-500 to-orange-600 border-amber-300',
              4: 'bg-gradient-to-r from-purple-600 to-fuchsia-700 border-purple-400',
            };
            const bgClass = partColors[group.part as keyof typeof partColors] || 'bg-gradient-to-r from-gray-600 to-gray-700 border-gray-400';

            return (
              <div key={group.part}>
                <div className={`${bgClass} rounded-2xl p-3.5 sm:p-4 mb-4 shadow-md text-white border-b-4`}>
                  <h2 className="font-black text-base sm:text-lg tracking-wide">{group.title}</h2>
                  <p className="text-white/90 text-xs sm:text-sm mt-0.5 font-medium">{group.desc}</p>
                </div>
                <div className="space-y-4">
                  {group.questions.map(({ q, displayNum }, qIdx) => {
                    const qNum = q.number !== undefined ? q.number : (displayNum || qIdx + 1);
                    return (
                      <div key={qNum || q.id || qIdx} id={`exam_q_${qNum}`}>
                        <QuestionCard
                          question={q}
                          displayNum={displayNum}
                          userAnswer={userAnswers[qNum]}
                          onChange={(ans) => handleAnswerChange(qNum, ans)}
                          shuffleSeed={shuffleSeed + Number(qNum)}
                          shuffleEnabled={shuffleEnabled}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ─── Confirm Submit Modal ─── */}
      {showConfirmSubmit && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
          <div className="bg-white rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl">
            <h3 className="text-xl font-bold text-gray-800 mb-2">Xác nhận nộp bài?</h3>
            <p className="text-gray-500 text-sm">Đã trả lời <strong className="text-teal-600">{answeredCount}/{totalQuestions}</strong> câu</p>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowConfirmSubmit(false)} className="flex-1 py-3 rounded-xl font-semibold text-gray-600 bg-gray-100">Tiếp tục làm</button>
              <button
                onClick={() => { submitSession(); handleSubmit(true); }}
                disabled={isSubmitting}
                className={`flex-1 py-3 rounded-xl font-bold text-white transition-all ${isSubmitting ? 'bg-gray-400 cursor-not-allowed' : 'bg-teal-600 hover:bg-teal-700'}`}
              >
                {isSubmitting
                  ? <span className="flex items-center justify-center gap-2"><span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin inline-block" />Đang nộp bài...</span>
                  : '🚀 Nộp bài!'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExamRoom;

// ============================================================
// QUESTION CARD & OTHERS
// ============================================================

const QuestionCard: React.FC<any> = ({ question, displayNum, userAnswer, onChange, shuffleSeed = 0, shuffleEnabled = false }) => {
  const normalizedQType = (question.type === 'true_false' || question.type === 'short_answer' || question.type === 'writing') ? question.type : 'multiple_choice';
  const qType = normalizedQType;
  const isAnswered = qType === 'true_false' ? isTFFullyAnswered(userAnswer, question.options || []) : qType === 'writing' ? hasEssayAnswer(userAnswer) : !!userAnswer;
  const questionImages = question.images || [];

  const imageUrls = useMemo(() => {
    return questionImages.map((img: any) => {
      if (question.text && (question.text.includes(img.filename) || (img.base64 && question.text.includes(img.base64.slice(0, 32))))) return null;
      const b64 = img.base64 || img.data;
      if (b64) {
        const contentType = img.contentType || img.type || 'image/png';
        return b64.startsWith('data:') ? b64 : `data:${contentType};base64,${b64}`;
      }
      return null;
    }).filter(Boolean);
  }, [questionImages, question.text]);

  const shuffledOptions = useMemo(() => {
    const opts = Array.isArray(question.options) ? question.options : [];
    if (opts.length === 0) return [];
    // ✅ FIX: Phòng KHÔNG bật xáo trộn → giữ nguyên thứ tự phương án gốc.
    if (!shuffleEnabled) return opts;
    if (qType === 'multiple_choice') return seededShuffle(opts, shuffleSeed);
    if (qType === 'true_false') {
      const dOpt = opts.find((o: any) => (o.letter || o.id || '').toLowerCase() === 'd');
      const movable = opts.filter((o: any) => (o.letter || o.id || '').toLowerCase() !== 'd');
      const shuffled = seededShuffle(movable, shuffleSeed);
      return dOpt ? [...shuffled, dOpt] : shuffled;
    }
    return opts;
  }, [question.options, qType, shuffleSeed, shuffleEnabled]);

  // ✅ Định dạng Icon và Label theo loại câu hỏi
  const TypeBadge = {
    multiple_choice: { icon: <List className="w-3.5 h-3.5" />, label: 'Trắc nghiệm', color: 'text-blue-700 bg-blue-100 border-blue-300' },
    true_false: { icon: <CheckCircle2 className="w-3.5 h-3.5" />, label: 'Đúng / Sai', color: 'text-teal-700 bg-teal-100 border-teal-300' },
    short_answer: { icon: <Type className="w-3.5 h-3.5" />, label: 'Trả lời ngắn', color: 'text-amber-700 bg-amber-100 border-amber-300' },
    writing: { icon: <FileEdit className="w-3.5 h-3.5" />, label: 'Tự luận', color: 'text-purple-700 bg-purple-100 border-purple-300' },
  }[qType as keyof typeof TypeBadge] || { icon: <List className="w-3.5 h-3.5" />, label: 'Trắc nghiệm', color: 'text-blue-700 bg-blue-100 border-blue-300' };

  return (
    <div className={`bg-white rounded-2xl border-2 overflow-hidden shadow-xs transition-shadow hover:shadow-md ${isAnswered ? 'border-teal-400 ring-1 ring-teal-200' : 'border-gray-200'}`}>
      
      {/* Header câu hỏi */}
      <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 sm:py-3 border-b border-gray-100 bg-slate-50">
        <div className="flex items-center gap-2.5">
          <div className={`px-3 sm:px-4 py-1 rounded-lg font-black text-xs sm:text-sm text-white shadow-xs ${isAnswered ? 'bg-teal-500' : 'bg-gray-500'}`}>
            Câu {displayNum}
          </div>
          {TypeBadge && (
            <div className={`flex items-center gap-1 px-2.5 py-0.5 rounded-md border text-[11px] sm:text-xs font-bold ${TypeBadge.color}`}>
              {TypeBadge.icon} {TypeBadge.label}
            </div>
          )}
        </div>
      </div>

      <div className="p-3.5 sm:p-5">
        {/* Nội dung câu hỏi & biểu thức toán */}
        {(() => {
          let cleanText = cleanQuestionText(question.text || question.question || '');
          if (question.mathExpression && !cleanText.includes(question.mathExpression)) {
            cleanText = cleanText ? `${cleanText}\n\n$$${question.mathExpression}$$` : `$$${question.mathExpression}$$`;
          }
          return (
            <MathText html={cleanText} className="text-gray-900 leading-relaxed text-sm sm:text-base mb-3 font-normal" block />
          );
        })()}
        
        {imageUrls.map((url: string, idx: number) => (
          <img key={idx} src={url} alt={`Hình ${idx + 1}`} className="max-w-full h-auto mt-2 mb-4 rounded-xl border border-gray-200 mx-auto max-h-[340px] shadow-xs" />
        ))}

        <div className="pt-1">
          {qType === 'multiple_choice' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2 sm:gap-2.5">
              {shuffledOptions.map((opt: any, idx: number) => {
                const optLetter = (opt.letter || opt.id || String.fromCharCode(65 + idx)).toUpperCase();
                const displayLetter = String.fromCharCode(65 + idx);
                const selected = userAnswer?.toUpperCase() === optLetter;
                return (
                  <label key={optLetter || idx} className={`flex items-start gap-2.5 sm:gap-3 p-3 rounded-xl border-2 cursor-pointer transition-all ${selected ? 'border-amber-400 bg-amber-50/80 shadow-xs ring-1 ring-amber-400' : 'border-gray-200 bg-white hover:border-teal-300 hover:bg-slate-50/50'}`}>
                    <input type="radio" value={optLetter} checked={selected} onChange={(e) => onChange(e.target.value)} className="hidden" />
                    <span className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center font-black text-xs sm:text-sm text-white shrink-0 mt-0.5 shadow-xs transition-colors ${selected ? 'bg-amber-500' : 'bg-teal-500'}`}>{displayLetter}</span>
                    <div className="flex-1 min-w-0 overflow-x-auto text-gray-800 text-xs sm:text-sm md:text-base leading-snug pt-0.5">
                      <MathText html={opt.text || ''} />
                    </div>
                  </label>
                );
              })}
            </div>
          )}
          {qType === 'true_false' && <TrueFalseGrid options={shuffledOptions} userAnswer={userAnswer} onChange={onChange} />}
          {qType === 'short_answer' && (
            <div className="max-w-md">
              <input type="text" value={userAnswer || ''} onChange={(e) => onChange(e.target.value)} placeholder="Nhập đáp án số..." className="w-full px-4 py-3 border-2 border-gray-300 rounded-xl focus:border-teal-500 focus:ring-2 focus:ring-teal-200 outline-none font-bold text-gray-800 text-sm sm:text-base transition" />
            </div>
          )}
          {qType === 'writing' && <EssayQuestionInput value={userAnswer} onChange={onChange} maxImages={3} />}
        </div>
      </div>
    </div>
  );
};

// ✅ NÂNG CẤP BẢNG ĐÚNG/SAI
const TrueFalseGrid: React.FC<any> = ({ options, userAnswer, onChange }) => {
  const tfMap = useMemo(() => parseTFAnswer(userAnswer), [userAnswer]);
  
  const handleSelect = (letter: string, val: 'T' | 'F') => {
    const current = { ...tfMap }; const key = letter.toLowerCase();
    if (current[key] === val) delete current[key]; else current[key] = val;
    onChange(serializeTFAnswer(current));
  };

  return (
    <div className="rounded-2xl border-2 border-teal-600 overflow-hidden shadow-xs mt-3 bg-white">
      {/* HEADER BẢNG MÀU TEAL */}
      <div className="grid grid-cols-[1fr_64px_64px] sm:grid-cols-[1fr_80px_80px] bg-teal-600 text-xs sm:text-sm font-black text-white uppercase divide-x-2 divide-teal-500 border-b-2 border-teal-600">
        <div className="px-3 sm:px-4 py-2.5 sm:py-3 flex items-center">Mệnh đề câu hỏi</div>
        <div className="py-2.5 sm:py-3 flex items-center justify-center gap-1"><CheckIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4"/> Đúng</div>
        <div className="py-2.5 sm:py-3 flex items-center justify-center gap-1"><XIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4"/> Sai</div>
      </div>
      
      {/* CÁC DÒNG MỆNH ĐỀ */}
      <div className="divide-y divide-gray-200">
        {options.map((opt: any, idx: number) => {
          const letter = (opt.letter || opt.id || String.fromCharCode(97 + idx)).toLowerCase();
          const displayLetter = String.fromCharCode(97 + idx); // a, b, c, d
          const cVal = tfMap[letter];
          
          return (
            <div key={letter || idx} className="grid grid-cols-[1fr_64px_64px] sm:grid-cols-[1fr_80px_80px] bg-white divide-x divide-gray-200 hover:bg-teal-50/20 transition-colors">
              
              <div className="px-3 sm:px-4 py-3 sm:py-3.5 flex gap-2.5 sm:gap-3 items-start min-w-0">
                <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-full bg-teal-50 text-teal-700 flex items-center justify-center text-xs sm:text-[13px] font-black shrink-0 shadow-xs border border-teal-200 mt-0.5">
                  {displayLetter}
                </span>
                <div className="flex-1 min-w-0 overflow-x-auto text-xs sm:text-sm md:text-base pt-0.5 text-gray-800 leading-relaxed">
                  <MathText html={opt.text || ''} />
                </div>
              </div>

              {/* NÚT ĐÚNG */}
              <button 
                type="button"
                onClick={() => handleSelect(letter, 'T')} 
                className={`flex items-center justify-center transition-all outline-none cursor-pointer min-h-[48px] ${
                  cVal === 'T' ? 'bg-emerald-500 text-white font-black shadow-inner' : 'hover:bg-emerald-50 text-gray-300'
                }`}
                title={`Chọn ${displayLetter}) Đúng`}
              >
                {cVal === 'T' ? <CheckIcon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" /> : <span className="text-xs font-semibold text-gray-300">Đ</span>}
              </button>

              {/* NÚT SAI */}
              <button 
                type="button"
                onClick={() => handleSelect(letter, 'F')} 
                className={`flex items-center justify-center transition-all outline-none cursor-pointer min-h-[48px] ${
                  cVal === 'F' ? 'bg-rose-500 text-white font-black shadow-inner' : 'hover:bg-rose-50 text-gray-300'
                }`}
                title={`Chọn ${displayLetter}) Sai`}
              >
                {cVal === 'F' ? <XIcon className="w-5 h-5 sm:w-6 sm:h-6 stroke-[3]" /> : <span className="text-xs font-semibold text-gray-300">S</span>}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};

