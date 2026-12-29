import { supabase as sharedSupabase } from './supabaseClient';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  Establishment,
  InspectionRecord,
  SystemSettings,
  YearDossier,
  ArchiveDocumentType,
  AuditLog
} from '../types/publicHealth';
import { DEFAULT_SYSTEM_SETTINGS } from '../types/publicHealth';

export interface OfficerAccount {
  id: string;
  officerCode: string;
  name: string;
  position: string;
  role: 'inspector' | 'head' | 'director' | 'executive';
  roleName: string;
  phone: string;
  email: string;
  pinCode: string; // รหัสผ่านหรือ PIN
  avatarColor: string;
  avatarUrl?: string;
  signatureUrl?: string; // ลายมือชื่อดิจิทัลสำหรับลงนามในเอกสาร
  lineId?: string; // LINE ID สำหรับติดต่อประสานงาน
}

export interface SignatureRequest {
  token: string;
  establishmentId: string;
  establishmentName: string;
  inspectionDate: string;
  inspectorName: string;
  totalScore: number;
  result: 'passed' | 'needs_correction';
  defectsSummary?: string[];
  status: 'pending' | 'signed' | 'expired';
  signerName?: string;
  signatureData?: string;
  signedAt?: string;
  createdAt: string;
}

/**
 * ฟังก์ชันสร้าง SHA-256 Hash สำหรับรหัส PIN ของเจ้าหน้าที่ (Web Crypto API)
 */
export async function hashPin(pin: string): Promise<string> {
  const clean = pin.trim();
  if (!clean) return '';
  try {
    const msgBuffer = new TextEncoder().encode(clean);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return clean;
  }
}

export const DEFAULT_OFFICER_SIGNATURE = 'data:image/svg+xml;utf8,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 90" width="240" height="90">
    <path d="M 30,58 C 45,28 58,22 72,46 C 82,64 92,38 108,35 C 120,33 138,68 158,48 C 172,34 190,40 210,56 M 50,72 C 85,68 150,62 215,58" fill="none" stroke="#1d4ed8" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 75,44 C 90,46 115,50 145,46" fill="none" stroke="#1d4ed8" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`
);

// รายชื่อเจ้าหน้าที่จริง กองสาธารณสุข อบต.โป่งน้ำร้อน
export const DEFAULT_OFFICERS: OfficerAccount[] = [
  {
    id: 'off-1',
    officerCode: 'PNR-HL-01',
    name: 'นางสาวรุ่งทิวา อุปนันท์',
    position: 'นักวิชาการสาธารณสุขปฏิบัติการ',
    role: 'inspector',
    roleName: 'นักวิชาการสาธารณสุขปฏิบัติการ (ทุกบทบาท)',
    phone: '081-000-0001',
    email: 'o.rungthiwa@gmail.com',
    pinCode: 'prn123',
    avatarColor: 'bg-emerald-600',
    avatarUrl: 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/avatars/PNR-HL-01_1792488788728.jpg',
    signatureUrl: 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/signatures/PNR-HL-01_1792488795940.jpg'
  },
  {
    id: 'off-2',
    officerCode: 'PNR-HL-02',
    name: 'นางสาวสาวิตรี ฟงประดิษฐ์',
    position: 'ผู้ช่วยเจ้าพนักงานสาธารณสุข',
    role: 'head',
    roleName: 'ผู้ช่วยเจ้าพนักงานสาธารณสุข (ทุกบทบาท)',
    phone: '081-000-0002',
    email: 'sawitree.nuizy@gmail.com',
    pinCode: 'prn123',
    avatarColor: 'bg-teal-600'
  },
  {
    id: 'off-3',
    officerCode: 'PNR-HL-03',
    name: 'นางสาวกัญญารัตน์ หน่อราช',
    position: 'พนักงานจ้างเหมาบริการ',
    role: 'director',
    roleName: 'พนักงานจ้างเหมาบริการ (ทุกบทบาท)',
    phone: '081-000-0003',
    email: 'nkanyarat19@gmail.com',
    pinCode: 'prn123',
    avatarColor: 'bg-blue-600'
  },
  {
    id: 'off-4',
    officerCode: 'PNR-ADMIN-01',
    name: 'นายเตชณัฐ ถาติ๊บ',
    position: 'Dev / ผู้ดูแลระบบ (Admin)',
    role: 'executive',
    roleName: 'Dev & Admin ระบบงานสารบรรณ (ทุกบทบาท)',
    phone: '081-000-0000',
    email: 'techanut0@gmail.com',
    pinCode: 'admin123',
    avatarColor: 'bg-indigo-600'
  }
];

class SanitationDataService {
  private supabase: SupabaseClient | null = null;
  private isCloudActive = false;

  constructor() {
    this.supabase = sharedSupabase;
    this.isCloudActive = Boolean(sharedSupabase);
    if (this.isCloudActive) {
      console.log('✓ Sanitation Data Service: Supabase Cloud Connected (Live Production)');
    } else {
      console.log('⚡ Sanitation Data Service: Running in Local Persistence Mode (Zero Cost)');
    }
  }

  isUsingCloud(): boolean {
    return this.isCloudActive;
  }

  // ติดตามการเปลี่ยนแปลงข้อมูลแบบ Real-time จาก Supabase Cloud
  subscribeToChanges(callback: () => void): () => void {
    if (!this.isCloudActive || !this.supabase) return () => { };
    try {
      const channel = this.supabase
        .channel('pnr-sanitation-live-sync')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'establishments' }, () => {
          callback();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'inspections' }, () => {
          callback();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'yearly_archives' }, () => {
          callback();
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'officers' }, () => {
          callback();
        })
        .subscribe();

      return () => {
        try {
          this.supabase?.removeChannel(channel);
        } catch { }
      };
    } catch (e) {
      console.warn('Realtime subscription error:', e);
      return () => { };
    }
  }

  // ๑. ดึงรายชื่อเจ้าหน้าที่ทั้งหมด (ดึงจาก Supabase Cloud หรือ LocalStorage)
  async getOfficers(): Promise<OfficerAccount[]> {
    if (this.isCloudActive && this.supabase) {
      try {
        const { data, error } = await this.supabase
          .from('officers')
          .select('*')
          .eq('is_active', true)
          .order('officer_code', { ascending: true });

        if (!error && data && data.length > 0) {
          let localCached: OfficerAccount[] = [];
          try {
            const saved = localStorage.getItem('PNR_OFFICERS_LIST');
            if (saved) localCached = JSON.parse(saved);
          } catch { }

          const cloudOfficers: OfficerAccount[] = data.map((row: any) => {
            const local = localCached.find(l => l.officerCode === row.officer_code || l.id === row.id);
            return {
              id: row.id,
              officerCode: row.officer_code,
              name: row.name,
              position: row.position,
              role: row.role,
              roleName: row.role_name || row.position,
              phone: row.phone || '',
              email: row.email || '',
              pinCode: row.pin_code,
              avatarColor: row.avatar_color || 'bg-emerald-600',
              avatarUrl: row.avatar_url || local?.avatarUrl || (row.officer_code === 'PNR-HL-01' ? 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/avatars/PNR-HL-01_1792488788728.jpg' : undefined),
              signatureUrl: row.signature_url || local?.signatureUrl || (row.officer_code === 'PNR-HL-01' ? 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/signatures/PNR-HL-01_1792488795940.jpg' : undefined),
              lineId: row.line_id || undefined
            };
          });
          try {
            localStorage.setItem('PNR_OFFICERS_LIST', JSON.stringify(cloudOfficers));
          } catch { }
          return cloudOfficers;
        }
      } catch (err) {
        console.warn('Cloud officers fetch fallback to local:', err);
      }
    }

    try {
      const saved = localStorage.getItem('PNR_OFFICERS_LIST');
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }

    return DEFAULT_OFFICERS;
  }

  // บันทึก / เพิ่มเจ้าหน้าที่ใหม่
  async saveOfficer(officer: OfficerAccount): Promise<OfficerAccount> {
    let resolvedAvatarUrl = officer.avatarUrl;
    let resolvedSigUrl = officer.signatureUrl;

    if (this.isCloudActive && this.supabase) {
      try {
        if (resolvedAvatarUrl && resolvedAvatarUrl.startsWith('data:')) {
          resolvedAvatarUrl = await this.uploadImage(resolvedAvatarUrl, 'avatars', officer.officerCode || 'officer');
        }
        if (resolvedSigUrl && resolvedSigUrl.startsWith('data:')) {
          resolvedSigUrl = await this.uploadImage(resolvedSigUrl, 'signatures', officer.officerCode || 'officer');
        }

        const syncedOfficer: OfficerAccount = {
          ...officer,
          avatarUrl: resolvedAvatarUrl,
          signatureUrl: resolvedSigUrl
        };

        const dbPayload = {
          officer_code: syncedOfficer.officerCode,
          name: syncedOfficer.name,
          position: syncedOfficer.position,
          role: syncedOfficer.role || 'inspector',
          role_name: syncedOfficer.roleName || syncedOfficer.position,
          phone: syncedOfficer.phone || '',
          email: syncedOfficer.email || '',
          pin_code: syncedOfficer.pinCode,
          avatar_color: syncedOfficer.avatarColor || 'bg-emerald-600',
          avatar_url: syncedOfficer.avatarUrl || null,
          signature_url: syncedOfficer.signatureUrl || null,
          line_id: syncedOfficer.lineId || null,
          is_active: true,
          updated_at: new Date().toISOString()
        };

        const { data: updateData, error: updateErr } = await this.supabase
          .from('officers')
          .update(dbPayload)
          .eq('officer_code', syncedOfficer.officerCode)
          .select();

        if (updateErr || !updateData || updateData.length === 0) {
          const { error: insErr } = await this.supabase
            .from('officers')
            .upsert(dbPayload, { onConflict: 'officer_code' });
          if (insErr) {
            console.warn('Could not upsert officer to cloud:', insErr);
          }
        }

        officer = syncedOfficer;
      } catch (err) {
        console.warn('Could not sync officer to cloud:', err);
      }
    }

    try {
      const list = await this.getOfficers();
      const idx = list.findIndex(o => o.officerCode === officer.officerCode || o.id === officer.id);
      let updated: OfficerAccount[];
      if (idx >= 0) {
        updated = [...list];
        updated[idx] = officer;
      } else {
        updated = [...list, officer];
      }
      localStorage.setItem('PNR_OFFICERS_LIST', JSON.stringify(updated));
    } catch (e) {
      console.error(e);
    }

    try {
      localStorage.setItem('PNR_CURRENT_OFFICER', JSON.stringify(officer));
    } catch { }

    const defIdx = DEFAULT_OFFICERS.findIndex(o => o.officerCode === officer.officerCode || o.id === officer.id);
    if (defIdx >= 0) {
      DEFAULT_OFFICERS[defIdx] = { ...DEFAULT_OFFICERS[defIdx], ...officer };
    }

    try {
      window.dispatchEvent(new Event('storage'));
      const bc = new BroadcastChannel('PNR_SANITATION_CHANNEL');
      bc.postMessage({ type: 'OFFICER_UPDATED', data: officer });
      bc.close();
    } catch { }

    return officer;
  }

  // ตรวจสอบความถูกต้องของรหัส PIN (รองรับทั้ง Plain Text และ SHA-256 Hash)
  async verifyPin(officer: OfficerAccount, pin: string): Promise<boolean> {
    const cleanPin = pin.trim();
    if (!cleanPin) return false;

    // 1. ตรวจสอบรหัสเดิมแบบ Plain text (สำหรับค่าเริ่มต้นระบบ)
    if (officer.pinCode === cleanPin) return true;

    // 2. ตรวจสอบรหัสแบบ SHA-256 Hash
    const hashedInput = await hashPin(cleanPin);
    if (officer.pinCode === hashedInput) return true;

    return false;
  }

  // ยืนยันตัวตนเจ้าหน้าที่ด้วย Email / รหัสเจ้าหน้าที่ + รหัสผ่าน
  async authenticateOfficer(identifier: string, pinCode: string): Promise<OfficerAccount | null> {
    const cleanId = identifier.trim().toLowerCase();
    const cleanPin = pinCode.trim();
    if (!cleanPin) return null;

    const officersList = await this.getOfficers();
    const officer = officersList.find(
      (o) =>
        o.officerCode.toLowerCase() === cleanId ||
        o.email.toLowerCase() === cleanId ||
        o.phone === cleanId ||
        o.id === cleanId
    );

    if (!officer) return null;

    const isValid = await this.verifyPin(officer, cleanPin);
    if (isValid) {
      // Auto-migrate: ถ้ารหัสเดิมยังเป็น Plain Text ให้แปลงเป็น SHA-256 ทันที
      if (officer.pinCode === cleanPin) {
        const hashed = await hashPin(cleanPin);
        officer.pinCode = hashed;
        await this.saveOfficer(officer);
      }
      localStorage.setItem('PNR_CURRENT_OFFICER', JSON.stringify(officer));
      return officer;
    }

    return null;
  }

  getCurrentOfficer(): OfficerAccount | null {
    let officer: OfficerAccount | null = null;
    try {
      const saved = localStorage.getItem('PNR_CURRENT_OFFICER');
      if (saved) {
        const parsed: OfficerAccount = JSON.parse(saved);
        const listStr = localStorage.getItem('PNR_OFFICERS_LIST');
        if (listStr) {
          const list: OfficerAccount[] = JSON.parse(listStr);
          const matched = list.find(o => o.officerCode === parsed.officerCode || o.id === parsed.id);
          if (matched) {
            officer = {
              ...matched,
              ...parsed,
              avatarUrl: parsed.avatarUrl || matched.avatarUrl,
              signatureUrl: parsed.signatureUrl || matched.signatureUrl
            };
          }
        }
        if (!officer) officer = parsed;
      }
    } catch {
      // fallback
    }
    if (!officer) {
      const listStr = localStorage.getItem('PNR_OFFICERS_LIST');
      if (listStr) {
        try {
          const list: OfficerAccount[] = JSON.parse(listStr);
          if (list && list.length > 0) officer = list[0];
        } catch { }
      }
    }
    if (!officer) {
      officer = { ...DEFAULT_OFFICERS[0] };
    }
    // Guarantee official avatar & electronic signature fallback for default officer
    if (officer && (officer.officerCode === 'PNR-HL-01' || officer.name.includes('รุ่งทิวา') || officer.id === 'off-1')) {
      if (!officer.avatarUrl) {
        officer.avatarUrl = 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/avatars/PNR-HL-01_1792488788728.jpg';
      }
      if (!officer.signatureUrl || officer.signatureUrl.includes('<svg') || officer.signatureUrl.includes('data:image/svg+xml')) {
        officer.signatureUrl = 'https://rqoehhdrinpdiabufqwj.supabase.co/storage/v1/object/public/pnr-documents/signatures/PNR-HL-01_1792488795940.jpg';
      }
    }
    return officer;
  }

  logoutOfficer() {
    localStorage.removeItem('PNR_CURRENT_OFFICER');
  }

  private parseFee(val: unknown, fallback: number): number {
    if (val === null || val === undefined || val === '') return fallback;
    const num = Number(val);
    return Number.isFinite(num) && num >= 0 ? num : fallback;
  }

  // แปลงข้อมูลจาก Frontend Establishment เป็น Supabase Row
  private mapToDbRow(est: Establishment): Record<string, any> {
    return {
      reg_number: est.regNumber,
      reg_type: est.regType,
      category: est.category,
      category_name: est.categoryName,
      business_name: est.businessName,
      applicant_type: est.applicantType || 'individual',
      owner_name: est.ownerName,
      citizen_id: est.citizenId,
      phone: est.phone || '',
      email: est.email || null,
      village: est.village || '',
      address: est.address || '',
      area_sqm: est.areaSqm || 0,
      worker_count: est.workerCount || 1,
      machine_horsepower: est.machineHorsepower || 0,
      lat: est.lat || 19.9288,
      lng: est.lng || 99.1685,
      status: est.status || 'active',
      issue_date: est.issueDate || null,
      expire_date: est.expireDate || null,
      annual_fee_due: est.annualFeeDue || est.expireDate || null,
      fee_amount: this.parseFee(est.feeAmount, 100),
      book_no: est.bookNo || '-',
      doc_no: est.docNo || null,
      food_place_type: est.foodPlaceType || 'selling',
      food_type_detail: est.foodTypeDetail || null,
      premise_characteristics: est.premiseCharacteristics || null,
      distribution_method: est.distributionMethod || null,
      operating_hours: est.operatingHours || null,
      inspector_name: est.inspectorName || null,
      inspector_position: est.inspectorPosition || null,
      receipt_no: est.receiptNo || null,
      receipt_book_no: est.receiptBookNo || est.bookNo || '-',
      receipt_date: est.receiptDate || null,
      application_submission_date: est.applicationSubmissionDate || null,
      temporary_slip_issued_date: est.temporarySlipIssuedDate || null,
      line_id: est.lineId || null,
      fax: est.fax || null,
      next_fee_due_date: est.nextFeeDueDate || null,
      clean_food_grade: est.cleanFoodGrade || null,
      notes: est.notes || ''
    };
  }

  // แปลงข้อมูลจาก Supabase Row + Archives กลับมาเป็น Frontend Establishment
  private mapFromDbRow(row: any, fallbackEst?: Establishment): Establishment {
    let archives: YearDossier[] = [];

    if (row.yearly_archives && Array.isArray(row.yearly_archives) && row.yearly_archives.length > 0) {
      archives = row.yearly_archives.map((ya: any) => ({
        year: ya.year,
        status: ya.status || 'complete',
        applicationDate: ya.application_date || '',
        inspectionDate: ya.inspection_date || '',
        paymentDate: ya.payment_date || '',
        receiptNo: ya.receipt_no || '',
        feeAmount: this.parseFee(ya.fee_amount, 100),
        licenseNo: ya.license_no || '',
        licenseIssueDate: ya.license_issue_date || '',
        licenseExpireDate: ya.license_expire_date || '',
        notes: ya.notes || '',
        documents: (ya.archived_documents || []).map((doc: any) => ({
          id: doc.id,
          type: doc.document_type as ArchiveDocumentType,
          title: doc.title,
          fileName: doc.file_name,
          fileSize: doc.file_size || '',
          fileUrl: doc.file_url || '',
          uploadedAt: doc.uploaded_at || '',
          uploadedBy: doc.uploaded_by || '',
          status: doc.status || 'verified',
          notes: doc.notes || ''
        }))
      }));
    } else if (fallbackEst?.yearlyArchives) {
      archives = fallbackEst.yearlyArchives;
    }

    // ตรวจสอบผลการตรวจล่าสุดจากตาราง inspections
    let latestInsp: any = null;
    if (row.inspections && Array.isArray(row.inspections) && row.inspections.length > 0) {
      const sorted = [...row.inspections].sort((a: any, b: any) => {
        const timeA = new Date(a.created_at || a.inspection_date).getTime();
        const timeB = new Date(b.created_at || b.inspection_date).getTime();
        return timeB - timeA;
      });
      latestInsp = sorted[0];
    }

    const hasPassed = latestInsp
      ? (latestInsp.result === 'passed' || latestInsp.result === 'pass' || String(latestInsp.result).includes('ผ่าน'))
      : (fallbackEst?.inspectionPassed ?? (row.status === 'active'));

    const effectiveInspectionDate = latestInsp?.inspection_date || fallbackEst?.inspectionDate || row.issue_date;
    const effectiveInspector = row.inspector_name || fallbackEst?.inspectorName || latestInsp?.inspector_name || 'นางสาวรุ่งทิวา อุปนันท์';
    const effectivePosition = row.inspector_position || fallbackEst?.inspectorPosition || latestInsp?.inspector_position || 'นักวิชาการสาธารณสุขปฏิบัติการ';
    const effectivePremiseCharacteristics = (row.premise_characteristics && row.premise_characteristics !== '-')
      ? row.premise_characteristics
      : (fallbackEst?.premiseCharacteristics && fallbackEst.premiseCharacteristics !== '-')
        ? fallbackEst.premiseCharacteristics
        : 'ตึกเดี่ยว 1 ชั้น';
    const effectiveScore = latestInsp ? Number(latestInsp.total_score) : (fallbackEst?.inspectionScore || 100);

    const effectiveLat = row.lat || latestInsp?.gps_checkin?.lat || fallbackEst?.lat || 19.9288;
    const effectiveLng = row.lng || latestInsp?.gps_checkin?.lng || fallbackEst?.lng || 99.1685;

    // อัปเดตวันที่ตรวจในแฟ้มประวัติรายปีถ้ามี
    if (archives.length > 0 && effectiveInspectionDate) {
      archives = archives.map(arch => {
        if (!arch.inspectionDate && (arch.year === 2568 || arch.year === 2569)) {
          return {
            ...arch,
            inspectionDate: effectiveInspectionDate,
            status: hasPassed ? 'complete' : arch.status
          };
        }
        return arch;
      });
    }

    // กรณีไม่มีแฟ้มรายปี ให้สร้างอัตโนมัติสำหรับปี 2568 และ 2569
    if (archives.length === 0) {
      archives = [
        {
          year: 2568,
          status: hasPassed ? 'complete' : 'pending_field_visit',
          applicationDate: row.issue_date || new Date().toISOString().split('T')[0],
          inspectionDate: effectiveInspectionDate,
          feeAmount: this.parseFee(row.fee_amount, 100),
          notes: row.notes || 'บันทึกผ่านระบบคลาวด์',
          documents: []
        },
        {
          year: 2569,
          status: 'pending_payment',
          applicationDate: '',
          feeAmount: this.parseFee(row.fee_amount, 100),
          documents: []
        }
      ];
    }

    return {
      id: row.id || fallbackEst?.id || `est-${Date.now()}`,
      regNumber: row.reg_number || fallbackEst?.regNumber || '',
      regType: row.reg_type || fallbackEst?.regType || 'บทส',
      category: row.category || fallbackEst?.category || 'hazardous',
      categoryName: row.category_name || fallbackEst?.categoryName || 'กิจการที่เป็นอันตรายต่อสุขภาพ',
      businessName: row.business_name || fallbackEst?.businessName || '',
      applicantType: row.applicant_type || fallbackEst?.applicantType || 'individual',
      ownerName: row.owner_name || fallbackEst?.ownerName || '',
      ownerAge: row.owner_age || fallbackEst?.ownerAge || (row.citizen_id === '3500901026441' || row.owner_name?.includes('จำนงค์') ? 67 : 35),
      citizenId: row.citizen_id || fallbackEst?.citizenId || '',
      phone: row.phone || fallbackEst?.phone || '',
      email: row.email || fallbackEst?.email || '',
      village: row.village || fallbackEst?.village || 'หมู่ที่ 7 บ้านต้นผึ้งใต้',
      address: row.address || fallbackEst?.address || '',
      areaSqm: row.area_sqm || fallbackEst?.areaSqm || 0,
      workerCount: row.worker_count || fallbackEst?.workerCount || 1,
      machineHorsepower: row.machine_horsepower || fallbackEst?.machineHorsepower || 0,
      lat: effectiveLat,
      lng: effectiveLng,
      status: row.status || fallbackEst?.status || 'active',
      issueDate: row.issue_date || fallbackEst?.issueDate || '',
      expireDate: row.expire_date || fallbackEst?.expireDate || '',
      annualFeeDue: row.annual_fee_due || fallbackEst?.annualFeeDue || row.expire_date || '',
      feeAmount: this.parseFee(row.fee_amount, this.parseFee(fallbackEst?.feeAmount, 100)),
      bookNo: row.book_no || fallbackEst?.bookNo || '-',
      docNo: row.doc_no || fallbackEst?.docNo || '',
      conditions: fallbackEst?.conditions || [
        'ผู้ประกอบการต้องปฏิบัติตามมาตรฐานสุขาภิบาลอย่างเคร่งครัด',
        'แสดงใบอนุญาตไว้ในที่เปิดเผยและเห็นได้ง่าย ณ สถานที่ประกอบการ'
      ],
      foodPlaceType: row.food_place_type || fallbackEst?.foodPlaceType || 'selling',
      foodTypeDetail: row.food_type_detail || fallbackEst?.foodTypeDetail || '',
      premiseCharacteristics: effectivePremiseCharacteristics,
      distributionMethod: row.distribution_method || fallbackEst?.distributionMethod || '',
      operatingHours: row.operating_hours || fallbackEst?.operatingHours || '',
      receiptBookNo: row.receipt_book_no || fallbackEst?.receiptBookNo || '-',
      receiptNo: row.receipt_no || fallbackEst?.receiptNo || '',
      receiptDate: row.receipt_date || fallbackEst?.receiptDate || '',
      applicationSubmissionDate: row.application_submission_date || fallbackEst?.applicationSubmissionDate || '',
      temporarySlipIssuedDate: row.temporary_slip_issued_date || fallbackEst?.temporarySlipIssuedDate || '',
      lineId: row.line_id || fallbackEst?.lineId || '',
      fax: row.fax || fallbackEst?.fax || '',
      nextFeeDueDate: row.next_fee_due_date || fallbackEst?.nextFeeDueDate || '',
      cleanFoodGrade: row.clean_food_grade || fallbackEst?.cleanFoodGrade || null,
      notes: row.notes || latestInsp?.inspector_notes || fallbackEst?.notes || '',
      inspectionScore: effectiveScore,
      inspectionPassed: hasPassed,
      inspectionDate: effectiveInspectionDate,
      inspectorName: effectiveInspector,
      inspectorPosition: effectivePosition,
      yearlyArchives: archives
    };
  }

  // ๒. ดึงข้อมูลสถานประกอบการทั้งหมดพร้อมแฟ้มเอกสารรายปี
  async getEstablishments(): Promise<Establishment[]> {
    const deletedIds: string[] = JSON.parse(localStorage.getItem('PNR_DELETED_ESTABLISHMENT_IDS') || '[]');

    let localCache: Establishment[] = [];
    try {
      const localData = localStorage.getItem('PNR_SANITATION_ESTABLISHMENTS');
      if (localData) {
        localCache = JSON.parse(localData);
      }
    } catch (e) {
      console.error('Error reading local cache:', e);
    }

    // กรองข้อมูลตัวอย่าง (Mock) และข้อมูลที่ถูกลบออกทั้งหมด
    const MOCK_IDS = [
      'est-001', 'est-002', 'est-003', 'est-004', 'est-005', 'est-006',
      'est-joy', 'est-boat', 'est-curry', 'est-cafe', 'est-cold', 'est-stream',
      'est-045', 'est-046', 'est-047'
    ];

    localCache = localCache.filter(item =>
      !MOCK_IDS.includes(item.id) &&
      !MOCK_IDS.includes(item.regNumber) &&
      !deletedIds.includes(item.id) &&
      !deletedIds.includes(item.regNumber)
    );

    if (this.isCloudActive && this.supabase) {
      try {
        const { data, error } = await this.supabase
          .from('establishments')
          .select(`
            *,
            yearly_archives (
              id,
              year,
              status,
              application_date,
              inspection_date,
              payment_date,
              receipt_no,
              fee_amount,
              license_no,
              license_issue_date,
              license_expire_date,
              notes,
              archived_documents (
                id,
                document_type,
                title,
                file_name,
                file_size,
                file_url,
                uploaded_at,
                uploaded_by,
                status,
                notes
              )
            ),
            inspections (
              id,
              inspection_date,
              inspector_name,
              inspector_position,
              total_score,
              max_score,
              result,
              inspector_notes,
              checklist_data,
              signatures,
              gps_checkin,
              created_at
            )
          `)
          .order('created_at', { ascending: false });

        if (!error && data && data.length > 0) {
          const nonDeletedData = data.filter((row: any) =>
            !deletedIds.includes(row.id) && !deletedIds.includes(row.reg_number)
          );
          const merged = nonDeletedData.map((row: any) => {
            const matchedLocal = localCache.find(
              l => l.regNumber === row.reg_number || l.businessName === row.business_name
            );
            return this.mapFromDbRow(row, matchedLocal);
          });

          // รักษาข้อมูลที่บันทึกในเครื่องที่ยังไม่ขึ้นคลาวด์
          const cloudIds = new Set(nonDeletedData.map((r: any) => r.id));
          const cloudRegs = new Set(nonDeletedData.map((r: any) => r.reg_number));
          const cloudNames = new Set(nonDeletedData.map((r: any) => r.business_name));
          const localOnly = localCache.filter(
            l => !cloudIds.has(l.id) && !cloudRegs.has(l.regNumber) && !cloudNames.has(l.businessName)
          );
          const finalMerged = [...merged, ...localOnly];

          // เก็บแคชล่าสุด
          localStorage.setItem('PNR_SANITATION_ESTABLISHMENTS', JSON.stringify(finalMerged));
          return finalMerged;
        } else if (!error && (!data || data.length === 0) && deletedIds.length === 0) {
          const isSeeded = localStorage.getItem('PNR_SYSTEM_SEEDED') === 'true';
          if (!isSeeded) {
            // ถ้า Cloud ว่างและไม่เคยซี้ด ให้ซี้ดข้อมูลจริง
            for (const item of localCache) {
              await this.saveEstablishmentToCloud(item);
            }
            localStorage.setItem('PNR_SYSTEM_SEEDED', 'true');
          }
        }
      } catch (err) {
        console.warn('Cloud fetch failed, using local cache:', err);
      }
    }

    return localCache;
  }

  // อัปโหลดไฟล์เอกสารเข้าสู่ Supabase Storage Bucket 'pnr-documents'
  async uploadDocumentFile(
    file: File,
    regNumber: string,
    year: number,
    slotType: string
  ): Promise<string | null> {
    if (!this.isCloudActive || !this.supabase) return null;
    try {
      const fileExt = file.name.split('.').pop() || 'pdf';
      const cleanReg = regNumber ? regNumber.replace(/[\/\\]/g, '-').trim() : 'general';
      const filePath = `${cleanReg}/FY_${year}/${slotType}_${Date.now()}.${fileExt}`;

      const { error: uploadError } = await this.supabase.storage
        .from('pnr-documents')
        .upload(filePath, file, {
          upsert: true,
          contentType: file.type || 'application/pdf'
        });

      if (uploadError) {
        console.warn('Supabase storage upload error:', uploadError);
        return null;
      }

      const { data: pubData } = this.supabase.storage
        .from('pnr-documents')
        .getPublicUrl(filePath);

      return pubData.publicUrl;
    } catch (err) {
      console.warn('Document upload failed:', err);
      return null;
    }
  }

  // อัปโหลดไฟล์รูปภาพหรือ Base64 Data URL เข้าสู่ Supabase Storage Bucket 'pnr-documents'
  async uploadImage(
    dataUrlOrFile: string | File,
    folder: 'avatars' | 'establishments' | 'inspections' | 'signatures',
    filename: string
  ): Promise<string> {
    if (!this.isCloudActive || !this.supabase) return typeof dataUrlOrFile === 'string' ? dataUrlOrFile : '';
    try {
      let fileBody: Blob;
      let contentType = 'image/jpeg';

      if (typeof dataUrlOrFile === 'string') {
        if (!dataUrlOrFile.startsWith('data:')) return dataUrlOrFile; // Already a cloud CDN URL
        const [header, payload] = dataUrlOrFile.split(',');
        const mimeMatch = header.match(/:(.*?);/);
        if (mimeMatch) contentType = mimeMatch[1];
        if (header.includes(';base64')) {
          const byteCharacters = atob(payload);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          fileBody = new Blob([byteArray], { type: contentType });
        } else {
          fileBody = new Blob([decodeURIComponent(payload)], { type: contentType });
        }
      } else {
        fileBody = dataUrlOrFile;
        contentType = dataUrlOrFile.type || 'image/jpeg';
      }

      const ext = contentType.includes('png') ? 'png' : contentType.includes('svg') ? 'svg' : 'jpg';
      const cleanName = filename.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/^_+|_+$/g, '') || 'img';
      const filePath = `${folder}/${cleanName}_${Date.now()}.${ext}`;

      const { error } = await this.supabase.storage
        .from('pnr-documents')
        .upload(filePath, fileBody, {
          contentType,
          upsert: true
        });

      if (error) {
        console.warn('Image storage upload warning:', error);
        return typeof dataUrlOrFile === 'string' ? dataUrlOrFile : '';
      }

      const { data: pubData } = this.supabase.storage
        .from('pnr-documents')
        .getPublicUrl(filePath);

      return pubData.publicUrl;
    } catch (err) {
      console.warn('Image upload error, fallback to dataUrl:', err);
      return typeof dataUrlOrFile === 'string' ? dataUrlOrFile : '';
    }
  }

  // ซิงค์สถานประกอบการและแฟ้มประวัติรายปีขึ้น Supabase Cloud
  private async saveEstablishmentToCloud(est: Establishment): Promise<string> {
    if (!this.isCloudActive || !this.supabase) return est.id;
    try {
      const dbRow = this.mapToDbRow(est);
      let estId: string = est.id;
      const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(est.id || '');

      // ๑. ตรวจสอบข้อมูลในตาราง establishments โดยใช้ UUID ก่อน หากไม่ใช่ UUID หรือไม่พบจึงค้นด้วย reg_number และ doc_no
      let existing: { id: string }[] | null = null;

      if (isUUID) {
        const { data } = await this.supabase
          .from('establishments')
          .select('id')
          .eq('id', est.id)
          .limit(1);
        if (data && data.length > 0) {
          existing = data;
        }
      }

      if ((!existing || existing.length === 0) && est.regNumber) {
        const { data } = await this.supabase
          .from('establishments')
          .select('id')
          .eq('reg_number', est.regNumber)
          .limit(1);
        if (data && data.length > 0) {
          existing = data;
        }
      }

      if ((!existing || existing.length === 0) && est.docNo) {
        const { data } = await this.supabase
          .from('establishments')
          .select('id')
          .eq('doc_no', est.docNo)
          .limit(1);
        if (data && data.length > 0) {
          existing = data;
        }
      }

      if (existing && existing.length > 0) {
        estId = existing[0].id;
        est.id = estId;
        const { error: updErr } = await this.supabase
          .from('establishments')
          .update({
            ...dbRow,
            updated_at: new Date().toISOString()
          })
          .eq('id', estId);
        if (updErr) {
          console.error('Failed to update establishment in Supabase:', updErr);
          throw updErr;
        }
      } else {
        const { data: inserted, error: insErr } = await this.supabase
          .from('establishments')
          .insert([dbRow])
          .select('id');
        if (!insErr && inserted && inserted.length > 0) {
          estId = inserted[0].id;
          est.id = estId;
        }
      }

      // ๒. ซิงค์ Yearly Archives และ Archived Documents ถ้ามี
      if (est.yearlyArchives && est.yearlyArchives.length > 0 && estId) {
        for (const dossier of est.yearlyArchives) {
          const { data: archData, error: archErr } = await this.supabase
            .from('yearly_archives')
            .upsert({
              establishment_id: estId,
              year: dossier.year,
              status: dossier.status || 'complete',
              fee_amount: this.parseFee(dossier.feeAmount, this.parseFee(est.feeAmount, 100)),
              receipt_no: dossier.receiptNo || est.receiptNo || null,
              license_no: dossier.licenseNo || est.docNo || null,
              license_issue_date: dossier.licenseIssueDate || est.issueDate || null,
              license_expire_date: dossier.licenseExpireDate || est.expireDate || null,
              notes: dossier.notes || null
            }, { onConflict: 'establishment_id,year' })
            .select('id');

          if (!archErr && archData && archData.length > 0) {
            const archId = archData[0].id;
            for (const doc of dossier.documents) {
              const { data: existingDoc } = await this.supabase
                .from('archived_documents')
                .select('id')
                .eq('archive_id', archId)
                .eq('document_type', doc.type)
                .maybeSingle();

              const enhancedPayload = {
                reg_number: est.regNumber || null,
                business_name: est.businessName || null,
                fiscal_year: dossier.year,
                title: doc.title,
                file_name: doc.fileName,
                file_size: doc.fileSize || '1.0 MB',
                file_url: doc.fileUrl,
                uploaded_by: doc.uploadedBy || 'เจ้าหน้าที่สาธารณสุข',
                status: doc.status || 'verified',
                notes: doc.notes || null
              };

              const fallbackPayload = {
                title: doc.title,
                file_name: doc.fileName,
                file_size: doc.fileSize || '1.0 MB',
                file_url: doc.fileUrl,
                uploaded_by: doc.uploadedBy || 'เจ้าหน้าที่สาธารณสุข',
                status: doc.status || 'verified',
                notes: doc.notes || null
              };

              if (existingDoc && existingDoc.id) {
                const { error: updErr } = await this.supabase
                  .from('archived_documents')
                  .update(enhancedPayload)
                  .eq('id', existingDoc.id);

                if (updErr) {
                  await this.supabase
                    .from('archived_documents')
                    .update(fallbackPayload)
                    .eq('id', existingDoc.id);
                }
              } else {
                const { error: insErr } = await this.supabase
                  .from('archived_documents')
                  .insert({
                    archive_id: archId,
                    document_type: doc.type,
                    ...enhancedPayload
                  });

                if (insErr) {
                  await this.supabase
                    .from('archived_documents')
                    .insert({
                      archive_id: archId,
                      document_type: doc.type,
                      ...fallbackPayload
                    });
                }
              }
            }
          }
        }
      }
    } catch (cloudErr) {
      console.warn('Cloud sync error:', cloudErr);
    }
    return est.id;
  }

  // ๓. บันทึก / อัปเดตข้อมูลสถานประกอบการ
  async saveEstablishment(est: Establishment): Promise<Establishment> {
    const prevId = est.id;

    const updateLocalList = (itemToSave: Establishment, matchPrevId?: string) => {
      try {
        const rawLocal = localStorage.getItem('PNR_SANITATION_ESTABLISHMENTS');
        const currentList: Establishment[] = rawLocal ? JSON.parse(rawLocal) : [];
        const existingIdx = currentList.findIndex(
          item =>
            item.id === itemToSave.id ||
            (matchPrevId && item.id === matchPrevId) ||
            (item.regNumber && item.regNumber === itemToSave.regNumber) ||
            (item.docNo && itemToSave.docNo && item.docNo === itemToSave.docNo)
        );
        let updatedList: Establishment[];

        if (existingIdx >= 0) {
          updatedList = [...currentList];
          updatedList[existingIdx] = itemToSave;
        } else {
          updatedList = [itemToSave, ...currentList];
        }

        localStorage.setItem('PNR_SANITATION_ESTABLISHMENTS', JSON.stringify(updatedList));
      } catch (e) {
        console.error('Error saving local establishment:', e);
      }
    };

    // ๑. อัปเดต Local Cache ทันทีโดยไม่ดึงข้อมูลเก่าจาก Cloud มาทับ
    updateLocalList(est, prevId);

    // ๒. ซิงค์ขึ้น Supabase Cloud และรับ UUID จริงกลับมา
    await this.saveEstablishmentToCloud(est);

    // ๓. อัปเดต Local Cache อีกครั้งกรณีที่ได้ UUID จาก Supabase
    updateLocalList(est, prevId);

    try {
      window.dispatchEvent(new Event('storage'));
      const bc = new BroadcastChannel('PNR_SANITATION_CHANNEL');
      bc.postMessage({ type: 'ESTABLISHMENT_SAVED', data: est });
      bc.close();
    } catch { }

    return est;
  }

  // ๓.๑ ลบข้อมูลสถานประกอบการ (ลบจริงทั้งใน Supabase Cloud และ Local Cache ถาวร)
  async deleteEstablishment(idOrRegNumber: string, regNumberFallback?: string): Promise<boolean> {
    try {
      // ๑. บันทึกลง Blacklist / Deleted Set ทันที เพื่อป้องกันไม่ให้ถูกซี้ดกลับมา
      const deletedIds: string[] = JSON.parse(localStorage.getItem('PNR_DELETED_ESTABLISHMENT_IDS') || '[]');
      if (!deletedIds.includes(idOrRegNumber)) deletedIds.push(idOrRegNumber);
      if (regNumberFallback && !deletedIds.includes(regNumberFallback)) deletedIds.push(regNumberFallback);
      localStorage.setItem('PNR_SYSTEM_SEEDED', 'true');

      // ๒. ดึงและอัปเดต Local Cache ทันที
      const rawLocal = localStorage.getItem('PNR_SANITATION_ESTABLISHMENTS');
      let currentList: Establishment[] = rawLocal ? JSON.parse(rawLocal) : [];
      const target = currentList.find(
        item => item.id === idOrRegNumber ||
          item.regNumber === idOrRegNumber ||
          (regNumberFallback && item.regNumber === regNumberFallback)
      );
      const targetReg = target?.regNumber || regNumberFallback || idOrRegNumber;
      if (target?.regNumber && !deletedIds.includes(target.regNumber)) {
        deletedIds.push(target.regNumber);
      }
      if (target?.id && !deletedIds.includes(target.id)) {
        deletedIds.push(target.id);
      }
      localStorage.setItem('PNR_DELETED_ESTABLISHMENT_IDS', JSON.stringify(deletedIds));

      const updatedList = currentList.filter(
        item => item.id !== idOrRegNumber &&
          item.regNumber !== targetReg &&
          (target ? item.id !== target.id : true)
      );
      localStorage.setItem('PNR_SANITATION_ESTABLISHMENTS', JSON.stringify(updatedList));

      // ๓. ลบใน Supabase Cloud แบบ Cascade ครบถ้วน
      if (this.supabase) {
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrRegNumber);
        let dbId: string | null = isUUID ? idOrRegNumber : (target?.id && /^[0-9a-f-]{36}$/i.test(target.id) ? target.id : null);

        if (!dbId && targetReg) {
          const { data } = await this.supabase
            .from('establishments')
            .select('id')
            .eq('reg_number', targetReg)
            .maybeSingle();
          if (data?.id) dbId = data.id;
        }

        // ลบข้อมูลที่เกี่ยวข้องและตารางหลัก
        if (dbId) {
          try {
            await this.supabase.from('inspections').delete().eq('establishment_id', dbId);
            const { data: archs } = await this.supabase.from('yearly_archives').select('id').eq('establishment_id', dbId);
            if (archs && archs.length > 0) {
              const archIds = archs.map((a: any) => a.id);
              await this.supabase.from('archived_documents').delete().in('archive_id', archIds);
              await this.supabase.from('yearly_archives').delete().eq('establishment_id', dbId);
            }
          } catch (cascadeErr) {
            console.warn('Sub-table delete note:', cascadeErr);
          }

          const { error: delErr } = await this.supabase
            .from('establishments')
            .delete()
            .eq('id', dbId);

          if (delErr) {
            console.warn('Failed to delete by dbId, trying reg_number fallback:', delErr);
            if (targetReg) {
              await this.supabase.from('establishments').delete().eq('reg_number', targetReg);
            }
          }
        } else if (targetReg) {
          await this.supabase.from('establishments').delete().eq('reg_number', targetReg);
        }
      }

      try {
        window.dispatchEvent(new Event('storage'));
        const bc = new BroadcastChannel('PNR_SANITATION_CHANNEL');
        bc.postMessage({ type: 'ESTABLISHMENT_DELETED', id: idOrRegNumber });
        bc.close();
      } catch { }

      return true;
    } catch (e) {
      console.error('Error deleting establishment:', e);
      return false;
    }
  }

  // ๓.๒ ลบแฟ้มเอกสารประจำปี
  async deleteYearArchive(establishmentId: string, year: number): Promise<boolean> {
    try {
      const establishments = await this.getEstablishments();
      const target = establishments.find(e => e.id === establishmentId || e.regNumber === establishmentId);
      if (target && target.yearlyArchives) {
        target.yearlyArchives = target.yearlyArchives.filter(a => a.year !== year);
        await this.saveEstablishment(target);
      }

      if (this.supabase && target) {
        const isUUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(target.id);
        let dbId: string | null = isUUID ? target.id : null;
        if (!dbId) {
          const { data } = await this.supabase
            .from('establishments')
            .select('id')
            .eq('reg_number', target.regNumber)
            .maybeSingle();
          if (data?.id) dbId = data.id;
        }

        if (dbId) {
          const { data: arch } = await this.supabase
            .from('yearly_archives')
            .select('id')
            .eq('establishment_id', dbId)
            .eq('year', year)
            .maybeSingle();

          if (arch?.id) {
            await this.supabase.from('archived_documents').delete().eq('archive_id', arch.id);
            await this.supabase.from('yearly_archives').delete().eq('id', arch.id);
          }
        }
      }
      return true;
    } catch (err) {
      console.error('Error deleting year archive:', err);
      return true;
    }
  }

  // ๔. บันทึกผลการตรวจสุขลักษณะสถานที่จริง
  async saveInspectionRecord(record: InspectionRecord): Promise<InspectionRecord> {
    try {
      const savedInspections = localStorage.getItem('PNR_SANITATION_INSPECTIONS');
      const list: InspectionRecord[] = savedInspections ? JSON.parse(savedInspections) : [];
      list.unshift(record);
      localStorage.setItem('PNR_SANITATION_INSPECTIONS', JSON.stringify(list));

      // อัปเดตสถานะในสถานประกอบการ
      const establishments = await this.getEstablishments();
      const target = establishments.find(e => e.id === record.establishmentId);
      if (target) {
        target.inspectionScore = record.totalScore;
        target.inspectionPassed = record.result === 'passed';
        target.inspectorName = record.inspectorName;
        target.inspectionDate = record.inspectionDate;
        target.status = record.result === 'passed' ? 'awaiting_payment' : 'pending_correction';
        await this.saveEstablishment(target);
      }

      // บันทึกลง Supabase
      if (this.isCloudActive && this.supabase && target) {
        const { data: estData } = await this.supabase
          .from('establishments')
          .select('id')
          .eq('reg_number', target.regNumber)
          .limit(1);

        const estDbId = estData?.[0]?.id || target.id;
        await this.supabase.from('inspections').insert({
          establishment_id: estDbId,
          inspection_date: record.inspectionDate,
          inspector_name: record.inspectorName,
          inspector_position: record.inspectorPosition || 'นักวิชาการสาธารณสุขปฏิบัติการ',
          total_score: record.totalScore,
          max_score: record.maxScore || 100,
          result: record.result,
          correction_days: record.correctionDays || null,
          correction_deadline: record.correctionDeadline || null,
          defects_summary: record.defectsSummary || [],
          inspector_notes: record.inspectorNotes || '',
          checklist_data: record.checklistItems || [],
          signatures: record.signatures || null,
          gps_checkin: record.gpsCheckIn || null
        });
      }
    } catch (e) {
      console.error('Error saving inspection record:', e);
    }

    return record;
  }

  // ๔.๑ สร้างคำขอลงนามผ่านมือถือระยะไกล (Mobile Remote Signature Request)
  async createSignatureRequest(data: Omit<SignatureRequest, 'token' | 'status' | 'createdAt'>): Promise<SignatureRequest> {
    const token = (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID()
      : `sig-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

    const newReq: SignatureRequest = {
      ...data,
      token,
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    // ๑. บันทึกลง LocalStorage
    try {
      const raw = localStorage.getItem('PNR_SIGNATURE_REQUESTS');
      const list: SignatureRequest[] = raw ? JSON.parse(raw) : [];
      list.unshift(newReq);
      localStorage.setItem('PNR_SIGNATURE_REQUESTS', JSON.stringify(list));
    } catch (e) {
      console.warn('Local save signature request error:', e);
    }

    // ๒. บันทึกลง Supabase (ถ้ามีตาราง signature_requests)
    if (this.isCloudActive && this.supabase) {
      try {
        await this.supabase.from('signature_requests').insert({
          token: newReq.token,
          establishment_id: newReq.establishmentId,
          establishment_name: newReq.establishmentName,
          inspection_date: newReq.inspectionDate,
          inspector_name: newReq.inspectorName,
          total_score: newReq.totalScore,
          result: newReq.result,
          defects_summary: newReq.defectsSummary || [],
          status: 'pending'
        });
      } catch (err) {
        console.warn('Supabase signature_requests insert error (table may need setup):', err);
      }
    }

    return newReq;
  }

  // ๔.๒ ดึงข้อมูลคำขอลงนามด้วย Token (สำหรับเปิดในมือถือผู้ประกอบการ)
  async getSignatureRequest(token: string): Promise<SignatureRequest | null> {
    if (!token) return null;

    // ลองดึงจาก Supabase ก่อน
    if (this.isCloudActive && this.supabase) {
      try {
        const { data, error } = await this.supabase
          .from('signature_requests')
          .select('*')
          .eq('token', token)
          .maybeSingle();

        if (!error && data) {
          return {
            token: data.token,
            establishmentId: data.establishment_id,
            establishmentName: data.establishment_name,
            inspectionDate: data.inspection_date,
            inspectorName: data.inspector_name,
            totalScore: Number(data.total_score) || 100,
            result: data.result,
            defectsSummary: data.defects_summary || [],
            status: data.status,
            signerName: data.signer_name,
            signatureData: data.signature_data,
            signedAt: data.signed_at,
            createdAt: data.created_at
          };
        }
      } catch (err) {
        console.warn('Supabase fetch signature request fallback:', err);
      }
    }

    // Fallback: LocalStorage
    try {
      const raw = localStorage.getItem('PNR_SIGNATURE_REQUESTS');
      if (raw) {
        const list: SignatureRequest[] = JSON.parse(raw);
        const found = list.find((r) => r.token === token);
        if (found) return found;
      }
    } catch {
      // ignore
    }

    return null;
  }

  // ๔.๓ บันทึกลายมือชื่อที่ผู้ประกอบการเซ็นผ่านมือถือ
  async submitRemoteSignature(token: string, signatureData: string, signerName: string): Promise<boolean> {
    const signedAt = new Date().toISOString();

    // ๑. อัปเดตใน LocalStorage
    try {
      const raw = localStorage.getItem('PNR_SIGNATURE_REQUESTS');
      if (raw) {
        const list: SignatureRequest[] = JSON.parse(raw);
        const idx = list.findIndex((r) => r.token === token);
        if (idx >= 0) {
          list[idx].status = 'signed';
          list[idx].signatureData = signatureData;
          list[idx].signerName = signerName;
          list[idx].signedAt = signedAt;
          localStorage.setItem('PNR_SIGNATURE_REQUESTS', JSON.stringify(list));
        }
      }
    } catch (e) {
      console.warn('Local update signature error:', e);
    }

    // ๒. อัปเดตใน Supabase
    if (this.isCloudActive && this.supabase) {
      try {
        await this.supabase
          .from('signature_requests')
          .update({
            status: 'signed',
            signature_data: signatureData,
            signer_name: signerName,
            signed_at: signedAt
          })
          .eq('token', token);
      } catch (err) {
        console.warn('Supabase signature update error:', err);
      }
    }

    return true;
  }


  // ๕. โหลดและบันทึกการตั้งค่าระบบและผู้ลงนาม (System Settings - user ใคร user มัน)
  async getSettings(officerId?: string): Promise<SystemSettings> {
    const currentOfficer = this.getCurrentOfficer();
    const resolvedId = officerId || currentOfficer?.id;

    if (this.isCloudActive && this.supabase && resolvedId) {
      try {
        const { data, error } = await this.supabase
          .from('system_settings')
          .select('*')
          .eq('id', `settings_${resolvedId}`)
          .maybeSingle();

        if (!error && data) {
          return {
            organizationName: data.organization_name || DEFAULT_SYSTEM_SETTINGS.organizationName,
            departmentName: data.department_name || DEFAULT_SYSTEM_SETTINGS.departmentName,
            district: data.district || DEFAULT_SYSTEM_SETTINGS.district,
            province: data.province || DEFAULT_SYSTEM_SETTINGS.province,
            fiscalYear: DEFAULT_SYSTEM_SETTINGS.fiscalYear,
            phoneNumber: data.phone_number || DEFAULT_SYSTEM_SETTINGS.phoneNumber,
            email: DEFAULT_SYSTEM_SETTINGS.email,
            website: DEFAULT_SYSTEM_SETTINGS.website,
            signatories: data.signatories || {
              ...DEFAULT_SYSTEM_SETTINGS.signatories,
              officerName: currentOfficer?.name || DEFAULT_SYSTEM_SETTINGS.signatories.officerName,
              officerPosition: currentOfficer?.position || DEFAULT_SYSTEM_SETTINGS.signatories.officerPosition
            },
            fees: data.fees || DEFAULT_SYSTEM_SETTINGS.fees,
            inspectionRules: data.inspection_rules || DEFAULT_SYSTEM_SETTINGS.inspectionRules
          };
        }
      } catch (err) {
        console.warn('Failed to load user settings from Supabase:', err);
      }
    }

    // Try officer-specific local cache
    try {
      if (resolvedId) {
        const userSaved = localStorage.getItem(`pnr_health_food_settings_${resolvedId}`);
        if (userSaved) return JSON.parse(userSaved);
      }
      const saved = localStorage.getItem('pnr_health_food_settings');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.signatories) {
          if (!parsed.signatories.mayorName || parsed.signatories.mayorName.includes('สมหมาย')) {
            parsed.signatories.mayorName = 'นายสมคิด พงษ์สุข';
          }
        }
        if (currentOfficer) {
          parsed.signatories = {
            ...parsed.signatories,
            officerName: currentOfficer.name,
            officerPosition: currentOfficer.position
          };
        }
        return parsed;
      }
    } catch {
      // fallback
    }

    // Default with current officer name and position
    if (currentOfficer) {
      return {
        ...DEFAULT_SYSTEM_SETTINGS,
        signatories: {
          ...DEFAULT_SYSTEM_SETTINGS.signatories,
          officerName: currentOfficer.name,
          officerPosition: currentOfficer.position
        }
      };
    }

    return DEFAULT_SYSTEM_SETTINGS;
  }

  async saveSettings(settings: SystemSettings, officerId?: string): Promise<boolean> {
    const currentOfficer = this.getCurrentOfficer();
    const resolvedId = officerId || currentOfficer?.id;

    try {
      if (resolvedId) {
        localStorage.setItem(`pnr_health_food_settings_${resolvedId}`, JSON.stringify(settings));
      }
      localStorage.setItem('pnr_health_food_settings', JSON.stringify(settings));
    } catch (e) {
      console.error('Failed to save settings locally:', e);
    }

    if (this.isCloudActive && this.supabase) {
      try {
        const signatoriesToSync = { ...settings.signatories };
        if (signatoriesToSync.mayorSignatureUrl && signatoriesToSync.mayorSignatureUrl.startsWith('data:')) {
          const uploadedMayor = await this.uploadImage(signatoriesToSync.mayorSignatureUrl, 'signatures', 'mayor_signature');
          if (uploadedMayor && !uploadedMayor.startsWith('data:')) {
            signatoriesToSync.mayorSignatureUrl = uploadedMayor;
            settings.signatories.mayorSignatureUrl = uploadedMayor;
          }
        }
        if (signatoriesToSync.officerSignatureUrl && signatoriesToSync.officerSignatureUrl.startsWith('data:')) {
          const uploadedOfficer = await this.uploadImage(signatoriesToSync.officerSignatureUrl, 'signatures', 'officer_signature');
          if (uploadedOfficer && !uploadedOfficer.startsWith('data:')) {
            signatoriesToSync.officerSignatureUrl = uploadedOfficer;
            settings.signatories.officerSignatureUrl = uploadedOfficer;
          }
        }

        const payload = {
          organization_name: settings.organizationName,
          department_name: settings.departmentName,
          district: settings.district,
          province: settings.province,
          phone_number: settings.phoneNumber,
          signatories: signatoriesToSync,
          fees: settings.fees,
          inspection_rules: settings.inspectionRules
        };

        if (resolvedId) {
          await this.supabase
            .from('system_settings')
            .upsert({ id: `settings_${resolvedId}`, ...payload }, { onConflict: 'id' });
        }
        await this.supabase
          .from('system_settings')
          .upsert({ id: 'current', ...payload }, { onConflict: 'id' });
        return true;
      } catch (err) {
        console.warn('Failed to save settings to Supabase:', err);
      }
    }

    return true;
  }

  // ==================== AUDIT TRAIL SYSTEM ====================
  async getAuditLogs(): Promise<AuditLog[]> {
    try {
      if (this.isCloudActive && this.supabase) {
        const { data, error } = await this.supabase
          .from('audit_logs')
          .select('*')
          .order('timestamp', { ascending: false })
          .limit(200);
        if (!error && data && data.length > 0) {
          return data.map((item: any) => ({
            id: item.id,
            timestamp: item.timestamp,
            action: item.action,
            actionTitle: item.action_title || item.actionTitle,
            establishmentId: item.establishment_id || item.establishmentId,
            establishmentName: item.establishment_name || item.establishmentName,
            officerName: item.officer_name || item.officerName,
            officerRole: item.officer_role || item.officerRole,
            details: item.details
          }));
        }
      }
    } catch (e) {
      console.warn('Failed to load audit logs from cloud, fallback to local:', e);
    }

    try {
      const local = localStorage.getItem('pnr_health_audit_logs');
      if (local) {
        return JSON.parse(local);
      }
    } catch {
      // fallback
    }

    // Default Seed Logs for immediate demonstration
    const seedLogs: AuditLog[] = [
      {
        id: 'log-1',
        timestamp: new Date(Date.now() - 1000 * 60 * 45).toISOString(),
        action: 'login',
        actionTitle: 'เข้าสู่ระบบ e-Service',
        officerName: 'นางสาวรุ่งทิวา อุปนันท์',
        officerRole: 'นักวิชาการสาธารณสุขปฏิบัติการ',
        details: 'เข้าสู่ระบบด้วยรหัส PIN เจ้าหน้าที่ สำเร็จ'
      },
      {
        id: 'log-2',
        timestamp: new Date(Date.now() - 1000 * 60 * 30).toISOString(),
        action: 'upload_doc',
        actionTitle: 'อัปโหลดชุดเอกสารลงพื้นที่ตรวจสนาม ๓ รายการ',
        establishmentId: 'est-044',
        establishmentName: 'สถานีบริการน้ำมัน ปตท. โป่งน้ำร้อน',
        officerName: 'นางสาวรุ่งทิวา อุปนันท์',
        officerRole: 'นักวิชาการสาธารณสุขปฏิบัติการ',
        details: 'อัปโหลดไฟล์ชุดลงพื้นที่ตรวจสนามรอบปี พ.ศ. ๒๕๖๙ ครบถ้วน (คำขอ + บัตร + ผลตรวจ)'
      },
      {
        id: 'log-3',
        timestamp: new Date(Date.now() - 1000 * 60 * 15).toISOString(),
        action: 'inspect',
        actionTitle: 'บันทึกผลการตรวจประเมินสุขลักษณะสถานที่',
        establishmentId: 'est-044',
        establishmentName: 'สถานีบริการน้ำมัน ปตท. โป่งน้ำร้อน',
        officerName: 'นางสาวรุ่งทิวา อุปนันท์',
        officerRole: 'นักวิชาการสาธารณสุขปฏิบัติการ',
        details: 'ผลการตรวจผ่านเกณฑ์มาตรฐาน ได้คะแนน ๙๕/๑๐๐ คะแนน'
      }
    ];

    try {
      localStorage.setItem('pnr_health_audit_logs', JSON.stringify(seedLogs));
    } catch { }

    return seedLogs;
  }

  async logAuditAction(entry: Omit<AuditLog, 'id' | 'timestamp'>): Promise<AuditLog> {
    const newLog: AuditLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      ...entry
    };

    // Save to LocalStorage
    try {
      const existing = await this.getAuditLogs();
      const updated = [newLog, ...existing].slice(0, 300);
      localStorage.setItem('pnr_health_audit_logs', JSON.stringify(updated));
    } catch (e) {
      console.warn('Failed to save audit log locally:', e);
    }

    // Save to Cloud if available
    if (this.isCloudActive && this.supabase) {
      try {
        await this.supabase.from('audit_logs').insert({
          id: newLog.id,
          timestamp: newLog.timestamp,
          action: newLog.action,
          action_title: newLog.actionTitle,
          establishment_id: newLog.establishmentId,
          establishment_name: newLog.establishmentName,
          officer_name: newLog.officerName,
          officer_role: newLog.officerRole,
          details: newLog.details
        });
      } catch (err) {
        console.warn('Failed to save audit log to Supabase:', err);
      }
    }

    return newLog;
  }

  // ==================== RENEWAL PIPELINE AUTOMATION ====================
  async renewEstablishmentLicense(
    establishmentId: string,
    targetYear: number,
    officerName: string
  ): Promise<Establishment | null> {
    const list = await this.getEstablishments();
    const estIndex = list.findIndex(e => e.id === establishmentId);
    if (estIndex === -1) return null;

    const est = list[estIndex];
    // Calculate new expire date: +1 year from current or next fiscal year
    const currentExpire = est.expireDate ? new Date(est.expireDate) : new Date();
    const newExpire = new Date(currentExpire);
    newExpire.setFullYear(newExpire.getFullYear() + 1);
    const newExpireStr = newExpire.toISOString().split('T')[0];
    const newIssueStr = new Date().toISOString().split('T')[0];

    // Update archives
    const currentArchives = est.yearlyArchives || [];
    const yearIndex = currentArchives.findIndex(a => a.year === targetYear);
    let updatedArchives: YearDossier[];

    if (yearIndex >= 0) {
      updatedArchives = [...currentArchives];
      updatedArchives[yearIndex] = {
        ...updatedArchives[yearIndex],
        status: 'complete',
        licenseExpireDate: newExpireStr,
        licenseIssueDate: newIssueStr,
        notes: `ต่ออายุใบอนุญาตประจำปี พ.ศ. ${targetYear} สำเร็จสมบูรณ์ โดย ${officerName}`
      };
    } else {
      updatedArchives = [
        ...currentArchives,
        {
          year: targetYear,
          status: 'complete',
          licenseExpireDate: newExpireStr,
          licenseIssueDate: newIssueStr,
          documents: [],
          notes: `ต่ออายุใบอนุญาตประจำปี พ.ศ. ${targetYear} สำเร็จสมบูรณ์ โดย ${officerName}`
        }
      ];
    }

    const updatedEst: Establishment = {
      ...est,
      status: 'active',
      issueDate: newIssueStr,
      expireDate: newExpireStr,
      yearlyArchives: updatedArchives
    };

    await this.saveEstablishment(updatedEst);

    // Auto-log audit action
    await this.logAuditAction({
      action: 'renew_license',
      actionTitle: `อนุมัติและต่ออายุใบอนุญาตประจำปี พ.ศ. ${targetYear}`,
      establishmentId: est.id,
      establishmentName: est.businessName,
      officerName: officerName,
      officerRole: 'เจ้าหน้าที่สาธารณสุข',
      details: `ต่ออายุใบอนุญาตสำเร็จ วันสิ้นอายุใหม่: ${newExpireStr} (สถานะ: ปกติ)`
    });

    return updatedEst;
  }

  // ==================== SSSS ZERO-LOSS BACKUP & RECOVERY ENGINE ====================
  async exportFullBackup(): Promise<string> {
    const establishments = await this.getEstablishments();
    const settings = await this.getSettings();
    const officers = await this.getOfficers();
    const auditLogs = await this.getAuditLogs();
    const currentOfficer = this.getCurrentOfficer();

    let inspections: InspectionRecord[] = [];
    try {
      const saved = localStorage.getItem('PNR_SANITATION_INSPECTIONS');
      if (saved) inspections = JSON.parse(saved);
    } catch { }

    const backupPayload = {
      version: '2.0-ssss',
      app: 'PongNamRon-Health-eService',
      organization: settings.organizationName || 'องค์การบริหารส่วนตำบลโป่งน้ำร้อน',
      exportedAt: new Date().toISOString(),
      exportedBy: currentOfficer ? `${currentOfficer.name} (${currentOfficer.position})` : 'เจ้าหน้าที่ผู้ดูแลระบบ',
      stats: {
        totalEstablishments: establishments.length,
        totalInspections: inspections.length,
        totalAuditLogs: auditLogs.length
      },
      data: {
        establishments,
        inspections,
        settings,
        officers,
        auditLogs
      }
    };

    return JSON.stringify(backupPayload, null, 2);
  }

  async downloadBackupFile(): Promise<{ filename: string; sizeKb: number }> {
    const jsonStr = await this.exportFullBackup();
    const now = new Date();
    const dateStr = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `PNR_Health_Backup_${dateStr}.json`;

    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);

    // Save timestamp of last backup
    localStorage.setItem('pnr_last_backup_time', now.toISOString());

    // Log to audit trail
    const officer = this.getCurrentOfficer();
    await this.logAuditAction({
      action: 'settings',
      actionTitle: 'สำรองฐานข้อมูลฉุกเฉินระดับระบบ (Full Data Backup)',
      officerName: officer?.name || 'เจ้าหน้าที่ระบบ',
      officerRole: officer?.position || 'Admin',
      details: `ส่งออกไฟล์สำรอง ${filename} เรียบร้อยแล้ว (ขนาด ~${Math.round(blob.size / 1024)} KB)`
    });

    return {
      filename,
      sizeKb: Math.round(blob.size / 1024)
    };
  }

  async restoreFullBackup(jsonString: string): Promise<{ success: boolean; message: string; count: number }> {
    try {
      const parsed = JSON.parse(jsonString);
      const data = parsed.data || parsed;

      if (!data || !Array.isArray(data.establishments)) {
        return {
          success: false,
          message: 'โครงสร้างไฟล์ไม่ถูกต้อง ไม่พบข้อมูลสถานประกอบการ (establishments)',
          count: 0
        };
      }

      // Restore to LocalStorage (both naming formats for absolute reliability)
      localStorage.setItem('pnr_health_establishments', JSON.stringify(data.establishments));
      localStorage.setItem('PNR_SANITATION_ESTABLISHMENTS', JSON.stringify(data.establishments));

      if (Array.isArray(data.inspections)) {
        localStorage.setItem('PNR_SANITATION_INSPECTIONS', JSON.stringify(data.inspections));
        localStorage.setItem('pnr_health_inspections', JSON.stringify(data.inspections));
      }
      if (data.settings && typeof data.settings === 'object') {
        localStorage.setItem('pnr_health_food_settings', JSON.stringify(data.settings));
        localStorage.setItem('pnr_health_system_settings', JSON.stringify(data.settings));
      }
      if (Array.isArray(data.officers)) {
        localStorage.setItem('PNR_OFFICERS_LIST', JSON.stringify(data.officers));
      }

      // Sync to cloud if active
      if (this.isCloudActive && this.supabase) {
        try {
          for (const est of data.establishments) {
            await this.saveEstablishment(est);
          }
        } catch (err) {
          console.warn('Could not sync restored establishments to cloud:', err);
        }
      }

      // Log to audit
      const officer = this.getCurrentOfficer();
      await this.logAuditAction({
        action: 'settings',
        actionTitle: 'กู้คืนฐานข้อมูลจากไฟล์สำรอง (System Data Restoration)',
        officerName: officer?.name || 'ผู้ดูแลระบบ',
        officerRole: officer?.position || 'Admin',
        details: `กู้คืนสถานประกอบการสำเร็จ ${data.establishments.length} แห่ง และแฟ้มสารบรรณที่เกี่ยวข้อง`
      });

      return {
        success: true,
        message: `กู้คืนข้อมูลสำเร็จ ${data.establishments.length} รายการ`,
        count: data.establishments.length
      };
    } catch (e: any) {
      return {
        success: false,
        message: `เกิดข้อผิดพลาดในการอ่านไฟล์: ${e.message}`,
        count: 0
      };
    }
  }

  getLastBackupTime(): string | null {
    try {
      return localStorage.getItem('pnr_last_backup_time');
    } catch {
      return null;
    }
  }
}

export const sanitationDataService = new SanitationDataService();

