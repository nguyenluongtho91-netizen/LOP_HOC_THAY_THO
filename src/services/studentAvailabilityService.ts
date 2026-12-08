import { supabase } from '@/lib/supabase';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export type PeriodKey = 'morning' | 'afternoon' | 'evening';
export type AvailabilitySlotKey = `${DayKey}_${PeriodKey}`;

export interface DayOption {
  key: DayKey;
  label: string;
  shortLabel: string;
}

export interface PeriodOption {
  key: PeriodKey;
  label: string;
  timeHint: string;
}

export const DAYS_OF_WEEK: DayOption[] = [
  { key: 'mon', label: 'Thứ 2', shortLabel: 'T2' },
  { key: 'tue', label: 'Thứ 3', shortLabel: 'T3' },
  { key: 'wed', label: 'Thứ 4', shortLabel: 'T4' },
  { key: 'thu', label: 'Thứ 5', shortLabel: 'T5' },
  { key: 'fri', label: 'Thứ 6', shortLabel: 'T6' },
  { key: 'sat', label: 'Thứ 7', shortLabel: 'T7' },
  { key: 'sun', label: 'Chủ nhật', shortLabel: 'CN' },
];

export const TIME_PERIODS: PeriodOption[] = [
  { key: 'morning', label: 'Sáng', timeHint: '07:00 – 11:30' },
  { key: 'afternoon', label: 'Chiều', timeHint: '13:30 – 17:00' },
  { key: 'evening', label: 'Tối', timeHint: '17:30 – 21:30' },
];

export const QUICK_HOUR_PRESETS: string[] = [
  '07:30 - 09:00',
  '09:00 - 10:30',
  '14:00 - 15:30',
  '15:30 - 17:00',
  '17:30 - 19:00',
  '19:00 - 20:30',
  '19:30 - 21:00',
];

export interface StudentAvailabilityRecord {
  id: string;
  student_id?: string | null;
  student_code?: string;
  full_name: string;
  grade?: string;
  class_name?: string;
  phone?: string;
  slots: AvailabilitySlotKey[];
  custom_hours: string;
  note?: string;
  source: 'portal' | 'public_link';
  updated_at: string;
}

export interface SaveAvailabilityResult {
  record: StudentAvailabilityRecord;
  syncedToCloud: boolean;
  errorMessage?: string;
}

const TITLE_PREFIX = '__STUDENT_AVAILABILITY__';
const LOCAL_LIST_KEY = 'thay_tho_student_availability_list_v1';
const LOCAL_MY_ID_KEY = 'thay_tho_my_availability_id_v1';

function generateUUID(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function normalizeSlug(input: string): string {
  return (input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function buildAvailabilityKey(params: {
  existingId?: string;
  studentCode?: string;
  fullName?: string;
  phone?: string;
}): string {
  if (params.existingId && params.existingId.trim()) {
    return params.existingId.trim();
  }
  if (params.studentCode && params.studentCode.trim()) {
    return `STU_${normalizeSlug(params.studentCode)}`;
  }
  const nameSlug = normalizeSlug(params.fullName || 'HS').slice(0, 24) || 'HS';
  const phoneSlug = normalizeSlug(params.phone || '').slice(-6);
  if (phoneSlug) {
    return `PUB_${nameSlug}_${phoneSlug}`;
  }
  return `PUB_${nameSlug}_${Date.now().toString(36).toUpperCase()}`;
}

export function makeSlotKey(day: DayKey, period: PeriodKey): AvailabilitySlotKey {
  return `${day}_${period}`;
}

export function formatSlotLabel(slotKey: string, short = false): string {
  const [dayKey, periodKey] = slotKey.split('_') as [DayKey, PeriodKey];
  const day = DAYS_OF_WEEK.find((d) => d.key === dayKey);
  const period = TIME_PERIODS.find((p) => p.key === periodKey);
  if (!day || !period) return slotKey;
  return short ? `${day.shortLabel} ${period.label}` : `${day.label} (${period.label})`;
}

function readLocalList(): StudentAvailabilityRecord[] {
  try {
    if (typeof window === 'undefined') return [];
    const raw = localStorage.getItem(LOCAL_LIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalList(records: StudentAvailabilityRecord[]): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_LIST_KEY, JSON.stringify(records));
  } catch {}
}

export function getSavedPublicAvailabilityId(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem(LOCAL_MY_ID_KEY);
  } catch {
    return null;
  }
}

export function setSavedPublicAvailabilityId(id: string): void {
  try {
    if (typeof window === 'undefined') return;
    localStorage.setItem(LOCAL_MY_ID_KEY, id);
  } catch {}
}

function mergeRecords(
  cloudList: StudentAvailabilityRecord[],
  localList: StudentAvailabilityRecord[]
): StudentAvailabilityRecord[] {
  const byId = new Map<string, StudentAvailabilityRecord>();
  for (const item of localList) {
    if (item?.id) byId.set(item.id, item);
  }
  for (const item of cloudList) {
    if (!item?.id) continue;
    const prev = byId.get(item.id);
    if (!prev || new Date(item.updated_at).getTime() >= new Date(prev.updated_at).getTime()) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
}

export async function fetchAllStudentAvailabilities(): Promise<StudentAvailabilityRecord[]> {
  const localList = readLocalList();
  try {
    const { data, error } = await supabase
      .from('exams')
      .select('id, title, data, created_at')
      .like('title', `${TITLE_PREFIX}%`);

    if (!error && Array.isArray(data)) {
      const cloudList: StudentAvailabilityRecord[] = data
        .map((row: any) => {
          const rec = row?.data as StudentAvailabilityRecord | undefined;
          if (!rec || !rec.full_name) return null;
          return {
            ...rec,
            id: rec.id || String(row.title).replace(TITLE_PREFIX, ''),
            slots: Array.isArray(rec.slots) ? rec.slots : [],
            custom_hours: rec.custom_hours || '',
            updated_at: rec.updated_at || row.created_at || new Date().toISOString(),
          };
        })
        .filter((item): item is StudentAvailabilityRecord => item !== null);

      const merged = mergeRecords(cloudList, localList);
      writeLocalList(merged);
      return merged;
    }
  } catch (err) {
    console.warn('Lỗi tải lịch rảnh học sinh từ Supabase:', err);
  }

  return localList.sort(
    (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime()
  );
}

export async function fetchStudentAvailabilityByIdOrCode(params: {
  id?: string | null;
  studentCode?: string | null;
}): Promise<StudentAvailabilityRecord | null> {
  const candidateIds: string[] = [];
  if (params.id) candidateIds.push(params.id);
  if (params.studentCode) {
    candidateIds.push(`STU_${normalizeSlug(params.studentCode)}`);
  }

  if (candidateIds.length === 0) return null;

  const localList = readLocalList();
  let localMatch: StudentAvailabilityRecord | null = null;
  for (const cid of candidateIds) {
    const found = localList.find((r) => r.id === cid);
    if (found) {
      localMatch = found;
      break;
    }
  }

  try {
    const titles = candidateIds.map((cid) => `${TITLE_PREFIX}${cid}`);
    const { data, error } = await supabase
      .from('exams')
      .select('title, data, created_at')
      .in('title', titles)
      .limit(1);

    if (!error && data && data.length > 0 && data[0]?.data) {
      const rec = data[0].data as StudentAvailabilityRecord;
      return {
        ...rec,
        id: rec.id || String(data[0].title).replace(TITLE_PREFIX, ''),
        slots: Array.isArray(rec.slots) ? rec.slots : [],
        custom_hours: rec.custom_hours || '',
      };
    }
  } catch (err) {
    console.warn('Lỗi tải lịch rảnh cá nhân từ Supabase:', err);
  }

  return localMatch;
}

export async function saveStudentAvailability(
  input: Omit<StudentAvailabilityRecord, 'updated_at'>
): Promise<SaveAvailabilityResult> {
  const record: StudentAvailabilityRecord = {
    ...input,
    full_name: input.full_name.trim(),
    student_code: input.student_code?.trim().toUpperCase() || undefined,
    grade: input.grade?.trim() || undefined,
    class_name: input.class_name?.trim() || undefined,
    phone: input.phone?.trim() || undefined,
    custom_hours: input.custom_hours.trim(),
    note: input.note?.trim() || undefined,
    slots: Array.from(new Set(input.slots)),
    updated_at: new Date().toISOString(),
  };

  // 1. Lưu LocalStorage ngay để phản hồi tức thì
  const currentLocal = readLocalList();
  const idx = currentLocal.findIndex((item) => item.id === record.id);
  const nextLocal =
    idx >= 0
      ? currentLocal.map((item, i) => (i === idx ? record : item))
      : [record, ...currentLocal];
  writeLocalList(nextLocal);

  // 2. Đồng bộ lên bảng exams của Supabase (1 dòng riêng theo student key)
  const title = `${TITLE_PREFIX}${record.id}`;
  try {
    const { data: existingRows, error: queryErr } = await supabase
      .from('exams')
      .select('id')
      .eq('title', title)
      .limit(1);

    if (queryErr) {
      return {
        record,
        syncedToCloud: false,
        errorMessage: queryErr.message,
      };
    }

    if (existingRows && existingRows.length > 0) {
      const { error: updateErr } = await supabase
        .from('exams')
        .update({ data: record })
        .eq('id', existingRows[0].id);

      if (updateErr) {
        return {
          record,
          syncedToCloud: false,
          errorMessage: updateErr.message,
        };
      }
    } else {
      const { error: insertErr } = await supabase.from('exams').insert({
        id: generateUUID(),
        title,
        data: record,
      });

      if (insertErr) {
        return {
          record,
          syncedToCloud: false,
          errorMessage: insertErr.message,
        };
      }
    }

    return { record, syncedToCloud: true };
  } catch (err: any) {
    return {
      record,
      syncedToCloud: false,
      errorMessage: err?.message || 'Lỗi kết nối máy chủ',
    };
  }
}

export async function deleteStudentAvailability(id: string): Promise<boolean> {
  const filtered = readLocalList().filter((item) => item.id !== id);
  writeLocalList(filtered);

  try {
    const { error } = await supabase
      .from('exams')
      .delete()
      .eq('title', `${TITLE_PREFIX}${id}`);
    return !error;
  } catch {
    return false;
  }
}
