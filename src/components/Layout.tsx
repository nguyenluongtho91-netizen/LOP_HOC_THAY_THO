// @ts-nocheck
import { useState } from 'react'
import { Outlet, Link, useLocation, useNavigate } from 'react-router-dom'
import { useAuthStore } from '@/store/authStore'
import {
  Video, Atom, FlaskConical,
  LayoutDashboard, Users, BookOpen, CalendarCheck, CalendarClock, Banknote,
  Mail, Settings, LogOut, FileText, MonitorPlay,
  GraduationCap, Sigma, FilePlus, Zap, FileType,
  ClipboardList, ClipboardCheck, MessageCircle, Calculator, PenTool, Target,
  Menu, X, Sparkles, ArrowLeft, Home, ChevronDown, Bell, Search, ExternalLink, ShieldCheck
} from 'lucide-react'
import HierarchicalGradeTree from './HierarchicalGradeTree'

export default function Layout() {
  const authStore = useAuthStore() as any
  const user      = authStore.user
  const isAdmin   = authStore.isAdmin
  const location  = useLocation()
  const navigate  = useNavigate()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  // Desktop sidebar: Mặc định thu gọn để giao diện toàn màn hình cực rộng
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(false)

  // Accordion state for 4 Main Hubs in Sidebar
  const [expandedPillars, setExpandedPillars] = useState<Record<string, boolean>>({
    p1: true,
    p2: false,
    p3: false,
    p4: false,
  })

  const togglePillar = (id: string) => {
    setExpandedPillars(prev => ({ ...prev, [id]: !prev[id] }))
  }

  const handleSignOut = async () => {
    if (authStore.logout) await authStore.logout()
    else if (authStore.signOut) await authStore.signOut()
    navigate('/login')
  }

  // ── TRỤ CỘT 1: QUẢN LÝ HỌC SINH & 21 LỚP HỌC ──
  const pillar1 = {
    id: 'p1',
    title: '1. Học Sinh & 21 Lớp Học',
    icon: Users,
    badge: '152 HS',
    badgeColor: 'bg-blue-500/20 text-blue-300 border-blue-400/30',
    items: [
      { path: '/dashboard',     icon: LayoutDashboard, label: 'Bảng điều khiển 4 Trụ Cột' },
      { path: '/students',      icon: Users,           label: 'Danh sách 152 học sinh' },
      { path: '/classes',       icon: BookOpen,        label: 'Quản lý 21 Lớp (K6-K12)' },
      { path: '/attendance',         icon: CalendarCheck,   label: 'Điểm danh chuyên cần' },
      { path: '/lich-ranh-hoc-sinh', icon: CalendarClock,   label: 'Lịch rảnh của học sinh' },
      { path: '/student-cards',      icon: GraduationCap,   label: 'In thẻ QR & Nhãn vở' },
    ],
  }

  // ── TRỤ CỘT 2: KHÓA HỌC & HỌC LIỆU ──
  const pillar2 = {
    id: 'p2',
    title: '2. Khóa Học & Bài Giảng',
    icon: BookOpen,
    badge: 'K6-K12',
    badgeColor: 'bg-purple-500/20 text-purple-300 border-purple-400/30',
    items: [
      { path: '/courses',        icon: BookOpen,   label: 'Kho bài giảng & Khóa học' },
      { path: '/word-tools',     icon: FileType,   label: 'Chuẩn hóa đề Word' },
      { path: '/whiteboard',     icon: PenTool,    label: 'Bảng vẽ Whiteboard' },
      { path: '/casio',          icon: Calculator, label: 'Máy tính Casio ảo' },
    ],
  }

  // ── TRỤ CỘT 3: THI CỬ & TẠO PHÒNG THI ──
  const pillar3 = {
    id: 'p3',
    title: '3. Thi Cử & Phòng Thi',
    icon: Target,
    badge: 'Online',
    badgeColor: 'bg-rose-500/20 text-rose-300 border-rose-400/30',
    items: [
      { path: '/exams',             icon: FileText,       label: 'Ngân hàng đề thi' },
      { path: '/create-pdf-exam',   icon: FilePlus,       label: 'Tạo đề PDF chuẩn BGD' },
      { path: '/create-tex-exam',   icon: Sigma,          label: 'Tạo đề thi LaTeX' },
      { path: '/create-worksheet',  icon: ClipboardList,  label: 'Phiếu bài tập về nhà' },
      { path: '/exam-rooms',        icon: MonitorPlay,    label: 'Phòng thi trực tuyến' },
      { path: '/homework',          icon: ClipboardCheck, label: 'Giao bài tập về nhà' },
      { path: '/phieu-grader',      icon: GraduationCap,  label: 'Chấm bài PhieuGrader' },
      { path: '/0345833133',        icon: Video,          label: '🔴 Live 0345.833.133' },
    ],
  }

  // ── TRỤ CỘT 4: TÀI CHÍNH, HỌC PHÍ & ZALO ──
  const pillar4 = {
    id: 'p4',
    title: '4. Học Phí, VietQR & Zalo',
    icon: Banknote,
    badge: 'VietQR',
    badgeColor: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/30',
    adminOnly: true,
    items: [
      { path: '/tuition',       icon: Banknote,      label: 'Quản lý học phí & VietQR', adminOnly: true },
      { path: '/zalo',          icon: MessageCircle, label: 'Zalo & Chăm sóc PH',      adminOnly: true },
      { path: '/debt-planner',  icon: Target,        label: '🎯 Sổ nợ & Tài chính',    adminOnly: true },
      { path: '/email',         icon: Mail,          label: 'Email / Tin nhắn',         adminOnly: true },
      { path: '/users',         icon: Settings,      label: 'Quản lý tài khoản',        adminOnly: true },
    ],
  }

  const displayName = user?.name || user?.full_name || user?.email || 'Thầy Thọ'
  const displayChar = displayName.charAt(0).toUpperCase()

  const renderNavItems = (items: any[]) => {
    return items.map((item) => {
      if (item.adminOnly && !isAdmin()) return null
      const isActive = location.pathname === item.path ||
        (item.path !== '/' && location.pathname.startsWith(item.path))
      const Icon = item.icon
      return (
        <Link
          key={item.path}
          to={item.path}
          onClick={() => {
            setMobileMenuOpen(false)
            setDesktopSidebarOpen(false)
          }}
          className={`flex items-center gap-3 px-3 py-2 rounded-xl transition-all duration-200 ${
            isActive
              ? 'bg-white text-slate-900 font-bold shadow-md transform scale-[1.02]'
              : 'text-slate-200 hover:bg-white/10 hover:text-white hover:translate-x-1'
          }`}
        >
          <Icon className={`w-4 h-4 ${isActive ? 'text-indigo-600' : 'opacity-80'}`} />
          <span className="text-xs font-semibold">{item.label}</span>
        </Link>
      )
    })
  }

  const renderSidebarContent = () => (
    <div className="flex-1 overflow-y-auto py-3 px-3 space-y-3 custom-scrollbar">
      {/* ── TRỤ CỘT 1 ── */}
      <div className="rounded-2xl bg-white/5 border border-white/10 p-2 transition-all">
        <button
          type="button"
          onClick={() => togglePillar('p1')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-all cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center">
              <Users className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-black uppercase tracking-wide text-white">{pillar1.title}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${pillar1.badgeColor}`}>
              {pillar1.badge}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expandedPillars.p1 ? 'rotate-180' : ''}`} />
          </div>
        </button>
        {expandedPillars.p1 && (
          <div className="mt-1 space-y-0.5 pt-1.5 border-t border-white/10">
            {renderNavItems(pillar1.items)}
          </div>
        )}
      </div>

      {/* ── TRỤ CỘT 2 ── */}
      <div className="rounded-2xl bg-white/5 border border-white/10 p-2 transition-all">
        <button
          type="button"
          onClick={() => togglePillar('p2')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-all cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-purple-500/20 text-purple-400 flex items-center justify-center">
              <BookOpen className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-black uppercase tracking-wide text-white">{pillar2.title}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${pillar2.badgeColor}`}>
              {pillar2.badge}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expandedPillars.p2 ? 'rotate-180' : ''}`} />
          </div>
        </button>
        {expandedPillars.p2 && (
          <div className="mt-1 space-y-1.5 pt-1.5 border-t border-white/10">
            {/* Chuyên đề Lấy Gốc Toán Nổi Bật */}
            <Link
              to="/lay-goc-toan"
              onClick={() => {
                setMobileMenuOpen(false)
                setDesktopSidebarOpen(false)
              }}
              className="flex items-center gap-2 px-3 py-2 rounded-xl bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 text-slate-950 font-black shadow-md hover:scale-[1.02] active:scale-[0.99] transition-all border border-amber-300"
            >
              <Zap className="w-3.5 h-3.5 fill-slate-950 text-slate-950 shrink-0" />
              <div className="flex-1 leading-tight">
                <div className="text-[11px] font-black uppercase">⚡ LẤY GỐC TOÁN</div>
                <div className="text-[8px] text-slate-900/80 font-bold">Chuyên đề trọng tâm</div>
              </div>
              <Sparkles className="w-3.5 h-3.5 text-slate-950" />
            </Link>

            {/* Cây phân cấp Khối Lớp */}
            <div className="pt-1">
              <HierarchicalGradeTree />
            </div>

            {/* Các công cụ soạn giảng */}
            <div className="space-y-0.5 pt-1 border-t border-white/10">
              {renderNavItems(pillar2.items)}
            </div>
          </div>
        )}
      </div>

      {/* ── TRỤ CỘT 3 ── */}
      <div className="rounded-2xl bg-white/5 border border-white/10 p-2 transition-all">
        <button
          type="button"
          onClick={() => togglePillar('p3')}
          className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-all cursor-pointer"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-6 h-6 rounded-lg bg-rose-500/20 text-rose-400 flex items-center justify-center">
              <Target className="w-3.5 h-3.5" />
            </div>
            <span className="text-xs font-black uppercase tracking-wide text-white">{pillar3.title}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${pillar3.badgeColor}`}>
              {pillar3.badge}
            </span>
            <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expandedPillars.p3 ? 'rotate-180' : ''}`} />
          </div>
        </button>
        {expandedPillars.p3 && (
          <div className="mt-1 space-y-0.5 pt-1.5 border-t border-white/10">
            {renderNavItems(pillar3.items)}
          </div>
        )}
      </div>

      {/* ── TRỤ CỘT 4 ── */}
      {(!pillar4.adminOnly || isAdmin()) && (
        <div className="rounded-2xl bg-white/5 border border-white/10 p-2 transition-all">
          <button
            type="button"
            onClick={() => togglePillar('p4')}
            className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl hover:bg-white/10 text-left transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
                <Banknote className="w-3.5 h-3.5" />
              </div>
              <span className="text-xs font-black uppercase tracking-wide text-white">{pillar4.title}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${pillar4.badgeColor}`}>
                {pillar4.badge}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-slate-400 transition-transform ${expandedPillars.p4 ? 'rotate-180' : ''}`} />
            </div>
          </button>
          {expandedPillars.p4 && (
            <div className="mt-1 space-y-0.5 pt-1.5 border-t border-white/10">
              {renderNavItems(pillar4.items)}
            </div>
          )}
        </div>
      )}
    </div>
  )

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      {/* ══════════════════════════════════════════════════════════════
          ── TOP NAVIGATION BAR: PHONG CÁCH TOÁN & HÓA TƯƠI SÁNG HIỆN ĐẠI ──
          ══════════════════════════════════════════════════════════════ */}
      <header className="sticky top-0 z-30 w-full bg-white/95 backdrop-blur-md border-b border-cyan-100/80 shadow-xs transition-all">
        <div className="max-w-[1720px] mx-auto px-2.5 sm:px-4 md:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4">
          
          {/* Cụm Trái: Nút Menu 4 Trụ Cột + Logo Toán & Hóa */}
          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            {/* Nút bấm mở Menu 4 Trụ Cột: Touch-friendly trên điện thoại, sang trọng trên máy tính */}
            <button
              type="button"
              onClick={() => {
                if (window.innerWidth < 768) {
                  setMobileMenuOpen(true)
                } else {
                  setDesktopSidebarOpen(prev => !prev)
                }
              }}
              className="flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-gradient-to-r from-cyan-600 via-blue-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500 text-white font-black text-xs shadow-md shadow-blue-500/20 transition-all duration-200 cursor-pointer active:scale-95 border border-cyan-300/40"
              title="Nhấn để đóng/mở Menu 4 Trụ Cột"
            >
              <Menu className="w-4 h-4 text-cyan-100 shrink-0" />
              <span className="hidden xs:inline tracking-wide text-[11px] sm:text-xs">Menu 4 Trụ Cột</span>
              <span className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black bg-white/20 text-white border border-white/20">
                Toán & Hóa
              </span>
            </button>

            {/* Logo Thương Hiệu Lớp Thầy Thọ - Phong Cách Toán Học & Hóa Học */}
            <Link 
              to="/" 
              className="flex items-center gap-1.5 sm:gap-2.5 pl-0.5 sm:pl-1 group shrink-0"
            >
              <div className="relative w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-tr from-cyan-500 via-blue-600 to-emerald-500 text-white flex items-center justify-center font-black shadow-md shadow-cyan-500/25 group-hover:scale-105 transition-transform shrink-0">
                <Atom className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
                <span className="absolute -bottom-1 -right-1 text-[9px] sm:text-[10px] font-black bg-amber-400 text-slate-950 px-1 rounded-full shadow-xs">∑</span>
              </div>
              <div>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  <span className="font-black text-xs sm:text-sm tracking-tight text-slate-900 group-hover:text-cyan-700 transition-colors uppercase">
                    TOÁN & HÓA THẦY THỌ
                  </span>
                  <span className="text-[9px] sm:text-[10px] font-extrabold px-1 sm:px-1.5 py-0.2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white rounded shadow-xs">
                    K6-K12
                  </span>
                </div>
                <p className="hidden md:block text-[10px] text-slate-500 font-semibold">
                  Hệ sinh thái dạy học Toán học (∑, ∫) & Hóa học (H₂O, C₆H₁₂)
                </p>
              </div>
            </Link>
          </div>

          {/* Cụm Giữa: Quick Links Tươi Sáng (Hiện trên Desktop/Màn hình lớn) */}
          <div className="hidden xl:flex items-center gap-1 bg-gradient-to-r from-slate-100 via-cyan-50 to-emerald-50 p-1 rounded-xl border border-cyan-100/80">
            <Link
              to="/dashboard"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname === '/dashboard' || location.pathname === '/'
                  ? 'bg-white text-cyan-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-cyan-700 hover:bg-white/60'
              }`}
            >
              <span>🔬 Bảng Điều Khiển</span>
            </Link>
            <Link
              to="/students"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname.startsWith('/students')
                  ? 'bg-white text-blue-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-blue-700 hover:bg-white/60'
              }`}
            >
              <span>👥 152 Học Sinh</span>
            </Link>
            <Link
              to="/classes"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname.startsWith('/classes')
                  ? 'bg-white text-indigo-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-indigo-700 hover:bg-white/60'
              }`}
            >
              <span>📐 21 Lớp</span>
            </Link>
            <Link
              to="/courses"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname.startsWith('/courses')
                  ? 'bg-white text-purple-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-purple-700 hover:bg-white/60'
              }`}
            >
              <span>🧪 Bài Giảng</span>
            </Link>
            <Link
              to="/exams"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname.startsWith('/exams')
                  ? 'bg-white text-rose-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-rose-700 hover:bg-white/60'
              }`}
            >
              <span>🎯 Đề Thi BGD</span>
            </Link>
            <Link
              to="/tuition"
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                location.pathname.startsWith('/tuition')
                  ? 'bg-white text-emerald-800 shadow-xs font-black'
                  : 'text-slate-600 hover:text-emerald-700 hover:bg-white/60'
              }`}
            >
              <span>💳 VietQR</span>
            </Link>
          </div>

          {/* Cụm Phải: Portal Học Sinh + Profile Thầy Thọ */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Nút xem Portal Học sinh */}
            <a
              href="/thi"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 sm:gap-1.5 px-2 sm:px-3 py-1.5 rounded-xl text-[11px] sm:text-xs font-black bg-gradient-to-r from-cyan-50 to-blue-50 hover:from-cyan-100 hover:to-blue-100 text-cyan-800 border border-cyan-200 transition-all shadow-xs"
              title="Mở giao diện phòng thi của học sinh"
            >
              <ExternalLink className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-cyan-600" />
              <span className="hidden sm:inline">Cổng Thi Học Sinh</span>
              <span className="sm:hidden">Phòng Thi</span>
            </a>

            {/* Profile Avatar & Dropdown */}
            <div className="flex items-center gap-1.5 sm:gap-2 pl-1 border-l border-slate-200">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-cyan-600 to-blue-600 text-white flex items-center justify-center font-bold text-xs shadow-xs ring-2 ring-cyan-200 shrink-0">
                {displayChar}
              </div>
              <div className="hidden lg:block text-left">
                <p className="text-xs font-bold text-slate-900 leading-none truncate max-w-[120px]">{displayName}</p>
                <span className="text-[9px] font-bold text-cyan-700 inline-flex items-center gap-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Toán & Hóa
                </span>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="p-1 sm:p-1.5 rounded-lg hover:bg-rose-50 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                title="Đăng xuất"
              >
                <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════
          ── DRAWER SIDEBAR DẠNG SLIDE-OVER SANG TRỌNG (DESKTOP & MOBILE) ──
          ══════════════════════════════════════════════════════════════ */}
      {/* Backdrop overlay mờ hiện đại khi mở Drawer Menu */}
      {(desktopSidebarOpen || mobileMenuOpen) && (
        <div 
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-40 transition-opacity duration-300"
          onClick={() => {
            setDesktopSidebarOpen(false)
            setMobileMenuOpen(false)
          }}
        />
      )}

      {/* Drawer Panel Trượt Ra */}
      <aside 
        className={`fixed top-0 left-0 bottom-0 w-80 max-w-[85vw] bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-col shadow-2xl z-50 transition-transform duration-300 ease-out border-r border-slate-800 ${
          desktopSidebarOpen || mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="h-16 flex items-center justify-between px-4 border-b border-white/10 bg-white/5 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center font-black">
              <GraduationCap className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="font-black text-xs uppercase tracking-wider text-white">LỚP HỌC THẦY THỌ</h2>
              <p className="text-[9px] text-indigo-300 font-medium">Hệ Thống 4 TrỤ Cột Toàn Diện</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setDesktopSidebarOpen(false)
              setMobileMenuOpen(false)
            }}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 hover:text-white transition-all cursor-pointer"
            title="Đóng menu"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Nội dung danh sách 4 Trụ Cột */}
        {renderSidebarContent()}

        {/* User Footer */}
        <div className="p-3.5 border-t border-white/10 bg-white/5 shrink-0 flex items-center justify-between">
          <div className="flex items-center gap-2.5 overflow-hidden">
            <div className="w-8 h-8 rounded-full bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
              {displayChar}
            </div>
            <div className="truncate">
              <p className="text-xs font-bold text-white truncate">{displayName}</p>
              <p className="text-[9px] text-slate-400 font-semibold">{user?.role || 'TEACHER'}</p>
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-600 text-rose-200 hover:text-white text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Thoát</span>
          </button>
        </div>
      </aside>

      {/* ── NỘI DUNG CHÍNH (TOÀN MÀN HÌNH CỰC RỘNG) ── */}
      <main className="flex-1 w-full max-w-[1720px] mx-auto p-4 sm:p-6 lg:p-8">
        <Outlet />
      </main>
    </div>
  )
}
