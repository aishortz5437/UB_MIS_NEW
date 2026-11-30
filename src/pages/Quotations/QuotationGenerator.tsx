import { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import { useReactToPrint } from 'react-to-print';
import {
  Printer,
  Plus,
  Trash2,
  Save,
  ArrowLeft,
  Loader2,
  Calendar,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Edit3,
  Copy,
  Sparkles,
  Building2,
  UserCheck,
  FileText,
  Check,
  ChevronRight,
  Maximize2,
  Minimize2,
  Eye,
  Layers,
  ArrowUp,
  ArrowDown,
  X,
  IndianRupee,
  Hash
} from 'lucide-react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { getReadableError } from '@/lib/errorHandler';
import { notifyDirectors } from '@/lib/notifications';
import { cn, buildCanonicalUbqn, parseEstablishedUbqn, formatDisplayUbqn, ensureWreDivision, getShorthand } from '@/lib/utils';
import { Division, Work } from '@/types/database';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';

// --- SERVICE PARTICULAR PRESETS ---
const SERVICE_PRESETS = [
  {
    title: 'Detailed Project Report (DPR)',
    particular: 'Preparation of Detailed Project Report (DPR) including alignment design, drawings & cost estimation',
    unit: 'Job',
    rate: 0,
    qty: 1
  },
  {
    title: 'Topographical Survey',
    particular: 'Topographical Survey using Total Station / DGPS and establishing benchmark control points',
    unit: 'Km',
    rate: 0,
    qty: 1
  },
  {
    title: 'Geotechnical Investigation',
    particular: 'Subsoil Exploration & Geotechnical Investigation including borehole drilling and standard penetration test (SPT)',
    unit: 'Mtr',
    rate: 0,
    qty: 1
  },
  {
    title: 'Traffic Volume Survey',
    particular: 'Traffic Volume Survey (7-day 24-hour Classified Volume Count & Axle Load Spectrum study)',
    unit: 'Station',
    rate: 0,
    qty: 1
  },
  {
    title: 'Hydrological & Hydraulic Study',
    particular: 'Hydrological and Hydraulic Study for bridge and cross-drainage structures as per IRC SP-13',
    unit: 'Site',
    rate: 0,
    qty: 1
  },
  {
    title: 'Architectural & Structural Drawings',
    particular: 'Preparation of Architectural & Structural Drawings, GAD and 3D Visualizations',
    unit: 'Set',
    rate: 0,
    qty: 1
  },
  {
    title: 'Road Safety Audit',
    particular: 'Comprehensive Road Safety Audit (RSA) for proposed alignment as per IRC:SP:88',
    unit: 'Km',
    rate: 0,
    qty: 1
  },
  {
    title: 'Proof Consultancy / Vetting',
    particular: 'Proof consultancy and structural design vetting of civil engineering structures',
    unit: 'Job',
    rate: 0,
    qty: 1
  }
];

const COMMON_UNITS = ['1 Job', 'Per Km', 'Per Mtr', 'Lumpsum'];

const SUBJECT_TEMPLATES = [
  'Preparation of Detailed Project Report (DPR) for ',
  'Topographical Survey and Geotechnical Investigation for ',
  'Consultancy Services for Feasibility Study of ',
  'Structural Design and Cost Estimation for ',
  'Hydrological & Hydraulic Study for Bridge across '
];

const NOTE_PRESETS = [
  'GST as applicable will be extra.',
  'Validity of this quotation is 30 days from date of issue.',
  'Work will commence within 7 days of receiving the Work Order / LOA.',
  'Field investigation is subject to clear weather and site access.',
  'Statutory and departmental approval fees shall be borne by the client.'
];

// --- RECIPIENT PRESET OPTIONS ---
const RECIPIENT_TITLE_OPTIONS = [
  'Executive Engineer',
  'Chief Engineer',
  'Project Manager',
];

const RECIPIENT_DIVISION_OPTIONS = [
  'Provincial Division',
  'Construction Division',
  'Temporary Division',
  'National Highway',
  'PMGSY',
  'Rural Works Department',
];

const RECIPIENT_DEPARTMENT_OPTIONS = [
  'Public Works Department',
];

// --- HELPER: CONVERT NUMBER TO INDIAN WORDS ---
const numberToWordsIndian = (num: number): string => {
  const rounded = Math.round(Number(num) || 0);
  if (rounded === 0) return 'Zero';
  if (rounded < 0) return 'Negative ' + numberToWordsIndian(Math.abs(rounded));

  const single = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
  const double = ['Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const formatLessThanThousand = (n: number): string => {
    let str = "";
    if (n > 99) {
      str += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n > 9 && n < 20) {
      str += double[n - 10] + " ";
    } else {
      str += tens[Math.floor(n / 10)] + " " + single[n % 10] + " ";
    }
    return str.trim();
  };

  let n = rounded;
  let res = "";
  const crore = Math.floor(n / 10000000);
  n %= 10000000;
  const lakh = Math.floor(n / 100000);
  n %= 100000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;

  if (crore > 0) res += formatLessThanThousand(crore) + " Crore ";
  if (lakh > 0) res += formatLessThanThousand(lakh) + " Lakh ";
  if (thousand > 0) res += formatLessThanThousand(thousand) + " Thousand ";
  if (n > 0) res += formatLessThanThousand(n);

  return res.trim() + " Only";
};

// --- PERSISTENT METADATA HELPERS ---
const QUOTE_META_STORAGE_KEY = 'ub_quotation_meta_v1';

interface StoredQuotationMeta {
  quoteMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE';
  displayTotal?: string | null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  quoteItems?: any[];
  notes?: string[];
  showTerms?: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  termsData?: any;
  date?: string | null;
  firm?: string;
  subsidiary?: string;
  division_id?: string;
  subCategory?: string | null;
  client?: string;
  division_display?: string;
  department?: string;
  address?: string;
  subject?: string;
  reference?: string;
}

const saveLocalQuoteMeta = (keys: (string | null | undefined)[], meta: StoredQuotationMeta) => {
  try {
    const raw = localStorage.getItem(QUOTE_META_STORAGE_KEY);
    const store: Record<string, StoredQuotationMeta> = raw ? JSON.parse(raw) : {};
    keys.forEach(k => {
      if (k && k.trim()) {
        store[k.trim()] = meta;
      }
    });
    localStorage.setItem(QUOTE_META_STORAGE_KEY, JSON.stringify(store));
  } catch (e) {
    console.warn('Could not save quotation meta to localStorage:', e);
  }
};

const getLocalQuoteMeta = (keys: (string | null | undefined)[]): StoredQuotationMeta | null => {
  try {
    const raw = localStorage.getItem(QUOTE_META_STORAGE_KEY);
    if (!raw) return null;
    const store: Record<string, StoredQuotationMeta> = JSON.parse(raw);
    for (const k of keys) {
      if (k && k.trim() && store[k.trim()]) {
        return store[k.trim()];
      }
    }
  } catch (e) {
    console.warn('Could not read quotation meta from localStorage:', e);
  }
  return null;
};

const encodeUnitWithMeta = (
  unit: string,
  mode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE',
  rawAmount?: string | number
): string => {
  const cleanUnit = (unit || '').replace(/^\[__M:(DETAIL|LUMPSUM|PERCENTAGE)(?::(.*?))?__\]/, '').trim();
  if (mode === 'DETAIL') return cleanUnit;
  if (mode === 'PERCENTAGE') {
    const encodedAmt = encodeURIComponent(String(rawAmount ?? ''));
    return `[__M:PERCENTAGE:${encodedAmt}__]${cleanUnit}`;
  }
  return `[__M:LUMPSUM__]${cleanUnit}`;
};

const decodeUnitWithMeta = (storedUnit: string | null | undefined): {
  cleanUnit: string;
  embeddedMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE' | null;
  embeddedAmount: string | null;
} => {
  const raw = String(storedUnit || '');
  const match = raw.match(/^\[__M:(DETAIL|LUMPSUM|PERCENTAGE)(?::(.*?))?__\](.*)$/);
  if (!match) {
    return { cleanUnit: raw, embeddedMode: null, embeddedAmount: null };
  }
  const embeddedMode = match[1] as 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE';
  let embeddedAmount: string | null = null;
  if (match[2] !== undefined) {
    try {
      embeddedAmount = decodeURIComponent(match[2]);
    } catch {
      embeddedAmount = match[2];
    }
  }
  return {
    cleanUnit: match[3] || '',
    embeddedMode,
    embeddedAmount,
  };
};

// Extract missing column reported by PostgREST or PostgreSQL
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const extractMissingColumnName = (error: any): string | null => {
  const msg = [error?.message, error?.details, error?.hint, typeof error === 'string' ? error : '']
    .filter(Boolean)
    .join(' ');
  const pgrstMatch = msg.match(/Could not find the '([^']+)' column/i);
  if (pgrstMatch?.[1]) return pgrstMatch[1];
  const pgMatch = msg.match(/column "([^"]+)" of relation/i);
  if (pgMatch?.[1]) return pgMatch[1];
  const pgSimpleMatch = msg.match(/column "([^"]+)" does not exist/i);
  if (pgSimpleMatch?.[1]) return pgSimpleMatch[1];
  const singleQuoteMatch = msg.match(/column '([^']+)' does not exist/i);
  if (singleQuoteMatch?.[1]) return singleQuoteMatch[1];
  const fieldMatch = msg.match(/has no field "([^"]+)"/i);
  if (fieldMatch?.[1]) return fieldMatch[1];
  return null;
};

// Column mappings for schema tolerance
const QUOTATION_ALTERNATE_COLUMNS: Record<string, string> = {
  quotation_date: 'date',
  department_name: 'department',
  division_name: 'division',
  reference_no: 'reference',
  section: 'ub_section',
  subcategory: 'sub_category',
  consultancy_cost: 'total_amount',
};

const QUOTATION_ITEM_ALTERNATE_COLUMNS: Record<string, string> = {
  description: 'particular',
};

const liveTableColumnsCache: Record<string, string[] | null> = {};

const getLiveTableColumns = async (tableName: string): Promise<string[] | null> => {
  if (tableName in liveTableColumnsCache && liveTableColumnsCache[tableName]) {
    return liveTableColumnsCache[tableName];
  }
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from(tableName as any) as any)
      .select('*')
      .limit(1);
    if (!error && Array.isArray(data) && data.length > 0 && data[0] && typeof data[0] === 'object') {
      const cols = Object.keys(data[0]);
      liveTableColumnsCache[tableName] = cols;
      return cols;
    }
  } catch {
    // ignore probe errors
  }
  return null;
};

// Align payload to live table columns
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const alignPayloadToLiveColumns = (tableName: string, rawPayload: Record<string, any>, liveCols: string[] | null): Record<string, any> => {
  if (!liveCols || liveCols.length === 0) return { ...rawPayload };
  const liveSet = new Set(liveCols);
  const altMap = tableName === 'quotations'
    ? QUOTATION_ALTERNATE_COLUMNS
    : tableName === 'quotation_items'
      ? QUOTATION_ITEM_ALTERNATE_COLUMNS
      : null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const aligned: Record<string, any> = {};

  for (const [key, val] of Object.entries(rawPayload)) {
    if (liveSet.has(key)) {
      aligned[key] = val;
    } else if (altMap && altMap[key] && liveSet.has(altMap[key])) {
      aligned[altMap[key]] = val;
    }
  }
  return aligned;
};

// Extract not-null column
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const extractNotNullColumnName = (error: any): string | null => {
  const msg = [error?.message, error?.details, error?.hint, typeof error === 'string' ? error : '']
    .filter(Boolean)
    .join(' ');
  const match = msg.match(/null value in column "([^"]+)"/i) || msg.match(/null value in column '([^']+)'/i);
  return match?.[1] || null;
};

// Self-healing insert
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const adaptiveInsertSingle = async (tableName: string, initialPayload: Record<string, any>) => {
  const liveCols = await getLiveTableColumns(tableName);
  const payload = alignPayloadToLiveColumns(tableName, initialPayload, liveCols);
  const triedAlternates = new Set<string>();
  for (let attempt = 0; attempt < 20; attempt++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase.from(tableName as any) as any)
      .insert([payload])
      .select('id')
      .single();

    if (!error) return { data, error: null };

    const missingCol = extractMissingColumnName(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      const removedValue = payload[missingCol];
      delete payload[missingCol];

      if (tableName === 'quotations' && QUOTATION_ALTERNATE_COLUMNS[missingCol]) {
        const altCol = QUOTATION_ALTERNATE_COLUMNS[missingCol];
        if (!triedAlternates.has(altCol) && !Object.prototype.hasOwnProperty.call(payload, altCol) && (!liveCols || liveCols.includes(altCol))) {
          triedAlternates.add(altCol);
          payload[altCol] = removedValue;
        }
      }
      continue;
    }

    const notNullCol = extractNotNullColumnName(error);
    if (notNullCol) {
      if (notNullCol === 'sn_no') {
        payload.sn_no = `W-${Date.now().toString().slice(-8)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        continue;
      }
      if (notNullCol.includes('date')) {
        payload[notNullCol] = initialPayload.quotation_date || new Date().toISOString().split('T')[0];
        continue;
      }
      if (notNullCol.includes('cost') || notNullCol.includes('amount') || notNullCol === 'version_no') {
        payload[notNullCol] = 0;
        continue;
      }
      if (payload[notNullCol] === null || payload[notNullCol] === undefined) {
        payload[notNullCol] = '';
        continue;
      }
    }

    const errMsg = [error?.message, error?.details, error?.hint].filter(Boolean).join(' ').toLowerCase();
    if (tableName === 'works' && errMsg.includes('sn_no') && !payload.sn_no) {
      payload.sn_no = `W-${Date.now().toString().slice(-8)}-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
      continue;
    }

    console.error(`[adaptiveInsertSingle] Unrecoverable error on '${tableName}':`, error);
    return { data: null, error };
  }
  return { data: null, error: new Error(`Adaptive insert into ${tableName} exceeded max retries`) };
};

// Self-healing update
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const adaptiveUpdateById = async (tableName: string, recordId: string, initialPayload: Record<string, any>) => {
  const liveCols = await getLiveTableColumns(tableName);
  const payload = alignPayloadToLiveColumns(tableName, initialPayload, liveCols);
  const triedAlternates = new Set<string>();
  for (let attempt = 0; attempt < 20; attempt++) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase.from(tableName as any) as any)
      .update(payload)
      .eq('id', recordId);

    if (!error) return { error: null };

    const missingCol = extractMissingColumnName(error);
    if (missingCol && Object.prototype.hasOwnProperty.call(payload, missingCol)) {
      const removedValue = payload[missingCol];
      delete payload[missingCol];

      if (tableName === 'quotations' && QUOTATION_ALTERNATE_COLUMNS[missingCol]) {
        const altCol = QUOTATION_ALTERNATE_COLUMNS[missingCol];
        if (!triedAlternates.has(altCol) && !Object.prototype.hasOwnProperty.call(payload, altCol) && (!liveCols || liveCols.includes(altCol))) {
          triedAlternates.add(altCol);
          payload[altCol] = removedValue;
        }
      }
      continue;
    }

    console.error(`[adaptiveUpdateById] Unrecoverable error on '${tableName}':`, error);
    return { error };
  }
  return { error: new Error(`Adaptive update on ${tableName} exceeded max retries`) };
};

interface QuotationRow {
  sn: string;
  particular: string;
  rate: number | string;
  unit: string;
  qty: number | string;
  amount: number | string;
}

export default function QuotationGenerator() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { toast } = useToast();
  const { profile } = useAuth();
  const actorName = profile?.full_name || 'Someone';
  const componentRef = useRef<HTMLDivElement>(null);
  const logoPath = '/Quotation-logo.png';

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const initialNavState = (location.state as any) || {};
  const initialLocalMeta = id ? getLocalQuoteMeta([id]) : null;
  const initialMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE' =
    initialNavState.quoteMode === 'LUMPSUM' || initialNavState.quoteMode === 'PERCENTAGE' || initialNavState.quoteMode === 'DETAIL'
      ? initialNavState.quoteMode
      : (initialLocalMeta?.quoteMode || 'DETAIL');

  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingQuote, setIsLoadingQuote] = useState(Boolean(id));
  const [zoomLevel, setZoomLevel] = useState<number>(0.85);
  const [originalUbqn, setOriginalUbqn] = useState<string>('');
  const [existingWorkName, setExistingWorkName] = useState<string | null>(null);
  const [divisions, setDivisions] = useState<Division[]>([]);
  const [quoteMode, setQuoteMode] = useState<'DETAIL' | 'LUMPSUM' | 'PERCENTAGE'>(initialMode);
  const [showTerms, setShowTerms] = useState<boolean>(
    typeof initialNavState.showTerms === 'boolean'
      ? initialNavState.showTerms
      : Boolean(initialLocalMeta?.showTerms)
  );
  const [isDirty, setIsDirty] = useState(false);
  useUnsavedChanges(isDirty);

  // UI state enhancements
  const [activeTab, setActiveTab] = useState<'doc' | 'client' | 'items' | 'terms'>('doc');
  const [gstIncluded, setGstIncluded] = useState(false);
  const prefetchedWorkRef = useRef<{ key: string; work: any | null } | null>(null);

  const scrollToSection = (tab: 'doc' | 'client' | 'items' | 'terms') => {
    setActiveTab(tab);
    document.getElementById(`section-${tab}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const handleFormScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const container = e.currentTarget;
    const scrollTop = container.scrollTop;
    const sections: Array<'doc' | 'client' | 'items' | 'terms'> = ['doc', 'client', 'items', 'terms'];
    let current: 'doc' | 'client' | 'items' | 'terms' = 'doc';
    for (const key of sections) {
      const el = document.getElementById(`section-${key}`);
      if (el && el.offsetTop - container.offsetTop <= scrollTop + 60) {
        current = key;
      }
    }
    setActiveTab(prev => (prev === current ? prev : current));
  };
  const [mobileView, setMobileView] = useState<'editor' | 'preview'>('editor');
  const [isFocusPreview, setIsFocusPreview] = useState(false);
  const [showPresetPicker, setShowPresetPicker] = useState(false);

  const [termsData, setTermsData] = useState(
    initialNavState.termsData && Array.isArray(initialNavState.termsData.stages)
      ? initialNavState.termsData
      : initialLocalMeta?.termsData && Array.isArray(initialLocalMeta.termsData.stages)
        ? initialLocalMeta.termsData
        : {
          stages: [
            { percentage: '50%', label: 'as advance, before mobilization.' },
            { percentage: '30%', label: 'after submitting the Draft report.' },
            { percentage: '20%', label: 'after submitting the Final report.' }
          ]
        }
  );

  const [notes, setNotes] = useState<string[]>(
    Array.isArray(initialNavState.notes)
      ? initialNavState.notes
      : Array.isArray(initialLocalMeta?.notes)
        ? initialLocalMeta.notes
        : ["GST as applicable will be extra."]
  );

  const isEditMode = location.pathname.includes('/edit/');

  const [header, setHeader] = useState({
    ubqn: '',
    firm: 'URBANBUILD™',
    subsidiary: '',
    ubSection: '',
    division_id: '',
    subCategory: '',
    date: '',
    client: 'Executive Engineer',
    division_display: '',
    department: '',
    address: '',
    subject: '',
    reference: '',
    docType: 'Quotation',
  });

  const [rows, setRows] = useState<QuotationRow[]>([
    { sn: '1', particular: '', rate: 0, unit: initialMode === 'LUMPSUM' ? 'Lumpsum' : '', qty: initialMode === 'LUMPSUM' ? 1 : 0, amount: 0 }
  ]);

  const handlePrint = useReactToPrint({
    contentRef: componentRef,
    documentTitle: `${header.docType || 'Quotation'}-${(buildCanonicalUbqn(header.ubqn, header.ubSection, header.docType) || (id && originalUbqn ? originalUbqn : '000')).toString().replace(/\s/g, '_').replace(/\//g, '-')}`,
    pageStyle: `
      @page {
        size: A4;
        margin: 0;
      }
      @media print {
        body {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      }
    `,
    onPrintError: (errorLocation, error) => {
      console.error('Print Error:', errorLocation, error);
      toast({
        title: "Print Warning",
        description: "Unable to open print dialog automatically.",
        variant: "destructive"
      });
    }
  });

  useEffect(() => {
    async function fetchDivisions() {
      const { data } = await supabase.from('divisions').select('*');
      const ensured = await ensureWreDivision(data, supabase);
      setDivisions(ensured);
    }
    fetchDivisions();
  }, []);

  // Sync missing division_id for legacy quotations once divisions are loaded
  useEffect(() => {
    if (!header.division_id && header.ubSection && divisions.length > 0) {
      const matched = divisions.find(d =>
        d.code.toLowerCase() === header.ubSection.toLowerCase() ||
        (d.code === 'Ar' && header.ubSection.toLowerCase() === 'arch') ||
        (d.code.toLowerCase() === 'arch' && header.ubSection.toLowerCase() === 'ar')
      );
      if (matched) {
        setHeader(prev => ({ ...prev, division_id: matched.id }));
      }
    }
  }, [divisions, header.division_id, header.ubSection]);

  const loadQuotationData = useCallback(async () => {
    if (!id) return;
    setIsLoadingQuote(true);
    try {
      const { data: quote, error: qError } = await supabase.from('quotations').select('*').eq('id', id).single();
      if (qError) throw qError;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { data: items, error: iError } = await supabase.from('quotation_items' as any).select('*').eq('quotation_id', id).order('id', { ascending: true });
      if (iError) throw iError;

      const storedQuoteUbqn = (quote.ubqn || '').trim();
      setOriginalUbqn(storedQuoteUbqn);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const navState = (location.state as any) || {};
      const localMeta = getLocalQuoteMeta([id, quote.work_id, storedQuoteUbqn]);

      let savedQuoteMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE' | null =
        navState.quoteMode === 'LUMPSUM' || navState.quoteMode === 'PERCENTAGE' || navState.quoteMode === 'DETAIL'
          ? navState.quoteMode
          : (localMeta?.quoteMode || null);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let savedMetaItems: any[] | null = Array.isArray(navState.quoteItems)
        ? navState.quoteItems
        : (Array.isArray(localMeta?.quoteItems) ? localMeta.quoteItems : null);

      if (quote.work_id) {
        try {
          const { data: workData } = await supabase
            .from('works')
            .select('*')
            .eq('id', quote.work_id)
            .maybeSingle();
          setExistingWorkName(workData ? (workData.work_name ?? null) : null);

          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const rawMeta = (workData as any)?.metadata;
          if (rawMeta && typeof rawMeta === 'object') {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const meta = rawMeta as any;
            if (typeof meta.include_gst === 'boolean') {
              setGstIncluded(!meta.include_gst);
            }
            if (!savedQuoteMode && (meta.quote_mode === 'LUMPSUM' || meta.quote_mode === 'PERCENTAGE' || meta.quote_mode === 'DETAIL')) {
              savedQuoteMode = meta.quote_mode;
            } else if (!savedQuoteMode && meta.percentage_mode === true) {
              savedQuoteMode = 'PERCENTAGE';
            }
            if (!savedMetaItems && Array.isArray(meta.quote_items) && meta.quote_items.length > 0) {
              savedMetaItems = meta.quote_items;
            }
            if (Array.isArray(meta.quote_notes)) {
              setNotes(meta.quote_notes);
            }
            if (typeof meta.quote_show_terms === 'boolean') {
              setShowTerms(meta.quote_show_terms);
            }
            if (meta.quote_terms_data && typeof meta.quote_terms_data === 'object' && Array.isArray(meta.quote_terms_data.stages)) {
              setTermsData(meta.quote_terms_data);
            }
          }
        } catch (wErr) {
          console.warn('Could not load linked work metadata:', wErr);
        }
      } else {
        setExistingWorkName(null);
      }

      if (Array.isArray(navState.notes)) {
        setNotes(navState.notes);
      } else if (Array.isArray(localMeta?.notes)) {
        setNotes(localMeta.notes);
      }
      if (typeof navState.showTerms === 'boolean') {
        setShowTerms(navState.showTerms);
      } else if (typeof localMeta?.showTerms === 'boolean') {
        setShowTerms(localMeta.showTerms);
      }
      if (navState.termsData && typeof navState.termsData === 'object' && Array.isArray(navState.termsData.stages)) {
        setTermsData(navState.termsData);
      } else if (localMeta?.termsData && typeof localMeta.termsData === 'object' && Array.isArray(localMeta.termsData.stages)) {
        setTermsData(localMeta.termsData);
      }

      const parsedUbqn = parseEstablishedUbqn(storedQuoteUbqn);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const rawQuote = quote as any;
      const authoritativeSector = parsedUbqn.sector || rawQuote.section || rawQuote.ub_section || '';
      const authoritativeDocType = parsedUbqn.docType || (quote.ubqn?.includes('(T)') ? 'Tender' : quote.ubqn?.includes('(H)') ? 'HR' : 'Quotation');

      const loadedDate = rawQuote.quotation_date || rawQuote.date || localMeta?.date || '';

      setHeader({
        ubqn: parsedUbqn.core || storedQuoteUbqn,
        firm: rawQuote.firm || localMeta?.firm || 'URBANBUILD™',
        subsidiary: rawQuote.subsidiary || localMeta?.subsidiary || '',
        ubSection: authoritativeSector === 'Arch' ? 'Ar' : authoritativeSector,
        division_id: rawQuote.division_id || localMeta?.division_id || '',
        subCategory: rawQuote.subcategory || rawQuote.sub_category || localMeta?.subCategory || '',
        date: loadedDate,
        client: rawQuote.client_name || localMeta?.client || 'Executive Engineer',
        division_display: rawQuote.division_name || rawQuote.division || localMeta?.division_display || '',
        department: rawQuote.department_name || rawQuote.department || localMeta?.department || '',
        address: rawQuote.address || localMeta?.address || '',
        subject: rawQuote.subject || localMeta?.subject || '',
        reference: rawQuote.reference_no || rawQuote.reference || localMeta?.reference || '',
        docType: authoritativeDocType,
      });

      let detectedEmbeddedMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE' | null = null;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let mappedItems = ((items || []) as any[]).map((item: any, idx: number) => {
        const { cleanUnit, embeddedMode, embeddedAmount } = decodeUnitWithMeta(item.unit);
        if (embeddedMode && !detectedEmbeddedMode) {
          detectedEmbeddedMode = embeddedMode;
        }
        const effectiveMode = savedQuoteMode || embeddedMode || detectedEmbeddedMode;
        const metaItem = savedMetaItems?.[idx];
        const restoredAmount = effectiveMode === 'PERCENTAGE'
          ? (embeddedAmount !== null && embeddedAmount !== ''
            ? embeddedAmount
            : (metaItem && metaItem.amount !== undefined ? metaItem.amount : item.amount))
          : item.amount;

        return {
          sn: item.sn,
          particular: item.description || item.particular || '',
          rate: Number(item.rate),
          unit: cleanUnit,
          qty: Number(item.qty),
          amount: restoredAmount
        };
      });

      if (!savedQuoteMode && detectedEmbeddedMode) {
        savedQuoteMode = detectedEmbeddedMode;
      }

      if (mappedItems.length === 0 && savedMetaItems && savedMetaItems.length > 0) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        mappedItems = savedMetaItems.map((m: any, idx: number) => ({
          sn: m.sn || String(idx + 1),
          particular: m.particular || m.description || '',
          rate: Number(m.rate) || 0,
          unit: decodeUnitWithMeta(m.unit).cleanUnit,
          qty: Number(m.qty) || 1,
          amount: m.amount ?? 0
        }));
      }

      let resolvedMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE' = 'DETAIL';
      if (savedQuoteMode) {
        resolvedMode = savedQuoteMode;
      } else {
        const hasStringAmount = mappedItems.some(i => typeof i.amount === 'string' && isNaN(Number(i.amount)));
        if (hasStringAmount) {
          resolvedMode = 'PERCENTAGE';
        } else if (
          mappedItems.length > 0 &&
          mappedItems.every(i =>
            Number(i.qty) === 1 &&
            (
              i.unit.toLowerCase().includes('lumpsum') ||
              i.unit.toLowerCase() === 'ls' ||
              i.unit.toLowerCase() === 'job' ||
              (Number(i.rate) > 0 && Number(i.rate) === Number(i.amount))
            )
          )
        ) {
          resolvedMode = 'LUMPSUM';
        } else {
          resolvedMode = 'DETAIL';
        }
      }
      setQuoteMode(resolvedMode);

      mappedItems.sort((a: { sn?: string | number }, b: { sn?: string | number }) => {
        const snA = (a.sn || '').toString();
        const snB = (b.sn || '').toString();
        return snA.localeCompare(snB, undefined, { numeric: true, sensitivity: 'base' });
      });

      if (mappedItems.length > 0) {
        setRows(mappedItems);
      }
    } catch (error) {
      console.error("Error loading quotation:", error);
      toast({
        title: "Error Loading Quotation",
        description: getReadableError(error) || "Could not load quotation details",
        variant: "destructive"
      });
    } finally {
      setIsLoadingQuote(false);
    }
  }, [id, location.state, toast]);

  useEffect(() => {
    loadQuotationData();
  }, [loadQuotationData]);

  const handlePrintAndReload = async () => {
    handlePrint();
  };

  const handleQuoteModeChange = (newMode: 'DETAIL' | 'LUMPSUM' | 'PERCENTAGE') => {
    setQuoteMode(newMode);
    setIsDirty(true);
    setRows(prevRows =>
      prevRows.map(row => {
        if (newMode === 'LUMPSUM') {
          const amt = Number(row.rate) || Number(row.amount) || 0;
          return { ...row, qty: 1, rate: amt, amount: amt, unit: row.unit?.trim() ? row.unit : 'Lumpsum' };
        } else if (newMode === 'PERCENTAGE') {
          return { ...row, qty: 1, rate: 0, amount: row.amount };
        } else {
          const isStringAmount = typeof row.amount === 'string' && isNaN(Number(row.amount));
          const computedAmount = isStringAmount ? 0 : (Number(row.rate) || 0) * (Number(row.qty) || 0);
          return { ...row, amount: computedAmount };
        }
      })
    );
  };

  const updateRow = (index: number, field: string, value: string | number) => {
    setIsDirty(true);
    setRows(prevRows => {
      const newRows = [...prevRows];
      const updatedRow = { ...newRows[index], [field]: value };

      const r = parseFloat(String(field === 'rate' ? value : updatedRow.rate)) || 0;
      const q = parseFloat(String(field === 'qty' ? value : updatedRow.qty)) || 0;

      if (quoteMode === 'PERCENTAGE') {
        // String kept as-is
      } else if (quoteMode === 'LUMPSUM') {
        updatedRow.qty = 1;
        updatedRow.amount = r;
      } else {
        updatedRow.amount = r * q;
      }

      newRows[index] = updatedRow;
      return newRows;
    });
  };

  const handleAddPreset = (preset: typeof SERVICE_PRESETS[0]) => {
    setIsDirty(true);
    setRows(prev => [
      ...prev,
      {
        sn: (prev.length + 1).toString(),
        particular: preset.particular,
        rate: preset.rate,
        unit: quoteMode === 'LUMPSUM' ? 'Lumpsum' : preset.unit,
        qty: quoteMode === 'LUMPSUM' ? 1 : preset.qty,
        amount: quoteMode === 'LUMPSUM' ? preset.rate : preset.rate * preset.qty
      }
    ]);
    setShowPresetPicker(false);
    toast({
      title: "Preset Added",
      description: `Added "${preset.title}" to particulars.`,
    });
  };

  const handleDuplicateRow = (index: number) => {
    setIsDirty(true);
    setRows(prev => {
      const target = prev[index];
      const cloned = { ...target, sn: `${prev.length + 1}` };
      const next = [...prev];
      next.splice(index + 1, 0, cloned);
      return next;
    });
  };

  const handleDeleteRow = (index: number) => {
    setIsDirty(true);
    if (rows.length === 1) {
      setRows([{ sn: '1', particular: '', rate: 0, unit: quoteMode === 'LUMPSUM' ? 'Lumpsum' : '', qty: quoteMode === 'LUMPSUM' ? 1 : 0, amount: 0 }]);
      return;
    }
    setRows(prev => prev.filter((_, i) => i !== index));
  };

  const handleRenumberRows = () => {
    setIsDirty(true);
    setRows(prev => prev.map((row, idx) => ({ ...row, sn: (idx + 1).toString() })));
    toast({
      title: "Renumbered",
      description: "Service particulars renumbered sequentially (1, 2, 3...).",
    });
  };

  const handleMoveRow = (index: number, direction: 'up' | 'down') => {
    if ((direction === 'up' && index === 0) || (direction === 'down' && index === rows.length - 1)) return;
    setIsDirty(true);
    setRows(prev => {
      const next = [...prev];
      const targetIndex = direction === 'up' ? index - 1 : index + 1;
      const temp = next[index];
      next[index] = next[targetIndex];
      next[targetIndex] = temp;
      return next;
    });
  };

  const numericTotal = useMemo(() => {
    if (quoteMode === 'PERCENTAGE') return 0;
    return rows.reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
  }, [rows, quoteMode]);

  const displayTotal = useMemo(() => {
    if (quoteMode === 'PERCENTAGE') {
      return rows.map(r => r.amount).filter(Boolean).join(" + ");
    }
    return `₹${numericTotal.toLocaleString('en-IN')}`;
  }, [rows, numericTotal, quoteMode]);

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const snA = (a.sn || '').toString();
      const snB = (b.sn || '').toString();
      return snA.localeCompare(snB, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [rows]);

  const isSectorDisabled = useMemo(() => {
    if (header.firm === 'URBANBUILD™') return false;
    if (header.firm === 'URBANBUILD™ Pvt. Ltd.' && header.subsidiary === 'Consultancy') return false;
    return true;
  }, [header.firm, header.subsidiary]);

  const handleGenerateAndSync = async (e?: React.MouseEvent) => {
    e?.preventDefault();

    let effectiveDivisionId = header.division_id;
    if (!effectiveDivisionId && isSectorDisabled && divisions.length > 0) {
      const realDiv = divisions.find(d => d.id !== 'wre-sector-fallback');
      effectiveDivisionId = realDiv ? realDiv.id : divisions[0].id;
    }

    if (!effectiveDivisionId) {
      toast({
        title: "Validation Error",
        description: "Please select a UB Sector before generating.",
        variant: "destructive",
      });
      setIsSaving(false);
      return;
    }
    if (header.ubSection === 'RnB' && !header.subCategory && !isSectorDisabled) {
      toast({
        title: "Validation Error",
        description: "Please select either Road or Bridge sub-type.",
        variant: "destructive",
      });
      return;
    }
    if (!header.ubqn || !header.ubqn.trim()) {
      toast({
        title: "Validation Error",
        description: "Please enter a UBQN number before generating.",
        variant: "destructive",
      });
      setIsSaving(false);
      return;
    }

    setIsSaving(true);
    try {
      let currentQuoteId = id;
      const lineItems = rows.map(row => {
        const parsedRate = typeof row.rate === 'number' ? row.rate : parseFloat(String(row.rate).replace(/[^0-9.-]/g, ''));
        const safeRate = !isNaN(parsedRate) && isFinite(parsedRate) ? parsedRate : 0;

        const parsedQty = typeof row.qty === 'number' ? row.qty : parseFloat(String(row.qty).replace(/[^0-9.-]/g, ''));
        const defaultQty = (quoteMode === 'LUMPSUM' || quoteMode === 'PERCENTAGE') ? 1 : 0;
        const safeQty = !isNaN(parsedQty) && isFinite(parsedQty) ? parsedQty : defaultQty;

        let safeAmount = 0;
        if (quoteMode === 'PERCENTAGE') {
          const parsedAmt = typeof row.amount === 'number' ? row.amount : parseFloat(String(row.amount).replace(/[^0-9.-]/g, ''));
          safeAmount = !isNaN(parsedAmt) && isFinite(parsedAmt) ? parsedAmt : 0;
        } else if (quoteMode === 'LUMPSUM') {
          safeAmount = safeRate;
        } else {
          safeAmount = safeRate * safeQty;
        }

        return {
          sn: String(row.sn || '').trim() || '1',
          description: String(row.particular || '').trim(),
          rate: safeRate,
          unit: encodeUnitWithMeta(String(row.unit || '').trim(), quoteMode, row.amount),
          qty: safeQty,
          amount: safeAmount,
        };
      });

      const rawItemsForMetadata = rows.map(row => ({
        sn: String(row.sn || '').trim() || '1',
        particular: String(row.particular || '').trim(),
        rate: Number(row.rate) || 0,
        unit: decodeUnitWithMeta(String(row.unit || '').trim()).cleanUnit,
        qty: (quoteMode === 'LUMPSUM' || quoteMode === 'PERCENTAGE') ? 1 : (Number(row.qty) || 0),
        amount: row.amount,
      }));

      const saveNumericTotal = quoteMode === 'PERCENTAGE'
        ? 0
        : lineItems.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);

      const fullUBQN = buildCanonicalUbqn(header.ubqn, header.ubSection, header.docType) || (isEditMode && originalUbqn ? originalUbqn.trim() : header.ubqn.trim());
      const standardizedSector = !isSectorDisabled && header.ubSection
        ? (header.ubSection === 'Ar' ? 'Arch' : header.ubSection)
        : '';
      const rawCoreUbqn = parseEstablishedUbqn(header.ubqn).core || header.ubqn.trim();
      const standardizedWorkUbqn = standardizedSector ? `${standardizedSector}- ${rawCoreUbqn}` : rawCoreUbqn;

      let resolvedDivisionId = effectiveDivisionId;
      if (effectiveDivisionId === 'wre-sector-fallback') {
        const { data: wreDivs } = await supabase
          .from('divisions')
          .select('id')
          .ilike('code', 'WRE')
          .order('created_at', { ascending: true })
          .limit(1);
        const wreDiv = Array.isArray(wreDivs) && wreDivs.length > 0 ? wreDivs[0] : null;
        if (wreDiv?.id) {
          resolvedDivisionId = wreDiv.id;
        } else {
          const fallbackDiv = divisions.find(d => d.id !== 'wre-sector-fallback');
          if (fallbackDiv) {
            resolvedDivisionId = fallbackDiv.id;
          } else {
            const { data: anyDiv } = await supabase.from('divisions').select('id').limit(1).maybeSingle();
            if (!anyDiv?.id) throw new Error('No divisions exist in the database. Please configure divisions first.');
            resolvedDivisionId = anyDiv.id;
          }
        }
      } else {
        const { data: divRecord, error: divErr } = await supabase
          .from('divisions')
          .select('id')
          .eq('id', effectiveDivisionId)
          .maybeSingle();
        if (divErr) throw divErr;
        if (divRecord?.id) {
          resolvedDivisionId = divRecord.id;
        } else {
          const fallbackDiv = divisions.find(d => d.id !== 'wre-sector-fallback');
          if (fallbackDiv) resolvedDivisionId = fallbackDiv.id;
        }
      }

      const secureSection = !isSectorDisabled
        ? (header.ubSection === 'Ar' ? 'Arch' : header.ubSection)
        : '';

      const clientShort = header.client ? getShorthand(header.client) : '';
      const divShort = header.division_display ? getShorthand(header.division_display) : '';
      const deptShort = header.department ? getShorthand(header.department) : '';
      const reflectedClient = [clientShort, divShort, deptShort, header.address].filter(Boolean).join(" ")
        || [header.client, header.division_display, header.department, header.address].filter(Boolean).join(" ")
        || 'Client';

      const quotationDateValue = header.date && header.date.trim() ? header.date.trim() : null;

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let existingWork: any = null;

      if (isEditMode && id) {
        const { data: quoteRecord } = await supabase
          .from('quotations')
          .select('work_id')
          .eq('id', id)
          .maybeSingle();

        if (quoteRecord?.work_id) {
          const { data: wData } = await supabase
            .from('works')
            .select('*')
            .eq('id', quoteRecord.work_id)
            .maybeSingle();
          if (wData) existingWork = wData;
        }
      }

      if (!existingWork) {
        const ubqnCandidates = Array.from(new Set([
          fullUBQN,
          standardizedWorkUbqn,
          rawCoreUbqn,
          ...(originalUbqn ? [originalUbqn.trim()] : [])
        ].filter(Boolean)));

        for (const candidate of ubqnCandidates) {
          const { data: foundByUbqn, error: ubqnSearchErr } = await supabase
            .from('works')
            .select('*')
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .ilike('ubqn' as any, candidate)
            .order('created_at', { ascending: false })
            .limit(1);
          if (foundByUbqn && foundByUbqn.length > 0) {
            existingWork = foundByUbqn[0];
            break;
          }
          if (ubqnSearchErr && extractMissingColumnName(ubqnSearchErr) === 'ubqn') {
            const { data: foundByQtn } = await supabase
              .from('works')
              .select('*')
              .ilike('qtn_no', candidate)
              .order('created_at', { ascending: false })
              .limit(1);
            if (foundByQtn && foundByQtn.length > 0) {
              existingWork = foundByQtn[0];
              break;
            }
          }
        }
      }

      let targetWorkId: string | null = null;

      if (!existingWork) {
        const newWorkMetadata = {
          type: 'Quotation',
          include_gst: !gstIncluded,
          base_cost: saveNumericTotal,
          quote_mode: quoteMode,
          percentage_mode: quoteMode === 'PERCENTAGE',
          display_total: quoteMode === 'PERCENTAGE' ? displayTotal : null,
          quote_items: rawItemsForMetadata,
          quote_notes: notes,
          quote_show_terms: showTerms,
          quote_terms_data: termsData,
        };

        const fullWorkInsertPayload = {
          ubqn: standardizedWorkUbqn || fullUBQN,
          work_name: rawItemsForMetadata[0]?.particular?.trim() || header.subject?.trim() || 'Quotation Work',
          client_name: reflectedClient,
          division_id: resolvedDivisionId,
          subcategory: header.ubSection === 'RnB' ? (header.subCategory as "Road" | "Bridge") : null,
          consultancy_cost: saveNumericTotal,
          status: 'Pipeline' as Work['status'],
          metadata: newWorkMetadata,
        };

        const { data: createdWork, error: createWorkErr } = await adaptiveInsertSingle('works', fullWorkInsertPayload);

        if (createdWork?.id) {
          targetWorkId = createdWork.id;
        } else {
          console.warn('Could not auto-create work record, proceeding with quotation save:', createWorkErr);
        }
      } else {
        targetWorkId = existingWork.id;
        const currentMeta = (existingWork.metadata && typeof existingWork.metadata === 'object' && !Array.isArray(existingWork.metadata))
          ? existingWork.metadata
          : {};

        const updatedMeta = {
          ...currentMeta,
          type: currentMeta.type || 'Quotation',
          include_gst: !gstIncluded,
          base_cost: saveNumericTotal,
          quote_mode: quoteMode,
          percentage_mode: quoteMode === 'PERCENTAGE',
          display_total: quoteMode === 'PERCENTAGE' ? displayTotal : null,
          quote_items: rawItemsForMetadata,
          quote_notes: notes,
          quote_show_terms: showTerms,
          quote_terms_data: termsData,
        };

        const primaryWorkName = rawItemsForMetadata[0]?.particular?.trim() || header.subject?.trim();
        const shouldUpdateWorkName = existingWork.status === 'Pipeline' && primaryWorkName;
        const resolvedWorkName = shouldUpdateWorkName
          ? primaryWorkName
          : (existingWork.work_name ?? existingWorkName ?? primaryWorkName ?? 'Quotation Work');

        const { error: updateWorkErr } = await adaptiveUpdateById('works', targetWorkId, {
          work_name: resolvedWorkName,
          client_name: reflectedClient,
          consultancy_cost: saveNumericTotal,
          division_id: resolvedDivisionId,
          subcategory: header.ubSection === 'RnB' ? (header.subCategory as "Road" | "Bridge") : null,
          updated_at: new Date().toISOString(),
          metadata: updatedMeta,
        });

        if (updateWorkErr) {
          console.warn('Could not update linked work record, proceeding with quotation save:', updateWorkErr);
        }
      }

      const quotePayload = {
        work_id: targetWorkId,
        division_id: resolvedDivisionId,
        ubqn: fullUBQN,
        firm: header.firm,
        subsidiary: header.subsidiary,
        section: secureSection,
        subcategory: header.subCategory || null,
        quotation_date: quotationDateValue,
        client_name: header.client,
        division_name: header.division_display,
        department_name: header.department,
        address: header.address,
        subject: header.subject,
        reference_no: header.reference,
        consultancy_cost: saveNumericTotal,
      };

      if (isEditMode && id) {
        const { error: updateQuoteErr } = await adaptiveUpdateById('quotations', id, quotePayload);

        if (updateQuoteErr) {
          throw updateQuoteErr;
        }
        currentQuoteId = id;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const supabaseAny = supabase as any;
        const { error: delItemsErr } = await supabaseAny
          .from('quotation_items')
          .delete()
          .eq('quotation_id', currentQuoteId);

        if (delItemsErr) {
          throw delItemsErr;
        }
      } else {
        const { data: newQuote, error: insertQuoteErr } = await adaptiveInsertSingle('quotations', quotePayload);

        if (insertQuoteErr || !newQuote) {
          throw insertQuoteErr || new Error('Failed to save quotation');
        }
        currentQuoteId = newQuote.id;
      }

      if (lineItems.length > 0 && currentQuoteId) {
        const liveItemCols = await getLiveTableColumns('quotation_items');
        let itemsWithQuoteId = lineItems.map(item =>
          alignPayloadToLiveColumns('quotation_items', {
            ...item,
            quotation_id: currentQuoteId,
          }, liveItemCols)
        );
        for (let attempt = 0; attempt < 8; attempt++) {
          const { error: insertItemsErr } = await (supabase as any)
            .from('quotation_items')
            .insert(itemsWithQuoteId);

          if (!insertItemsErr) break;

          const missingItemCol = extractMissingColumnName(insertItemsErr);
          if (missingItemCol && itemsWithQuoteId.length > 0 && Object.prototype.hasOwnProperty.call(itemsWithQuoteId[0], missingItemCol)) {
            console.warn(`[quotation_items] Stripping missing column '${missingItemCol}' and retrying.`);
            const altCol = QUOTATION_ITEM_ALTERNATE_COLUMNS[missingItemCol];
            itemsWithQuoteId = itemsWithQuoteId.map(row => {
              const copy = { ...row } as Record<string, unknown>;
              const removedVal = copy[missingItemCol];
              delete copy[missingItemCol];
              if (altCol && !Object.prototype.hasOwnProperty.call(copy, altCol)) {
                copy[altCol] = removedVal;
              }
              return copy as typeof row;
            });
            continue;
          }

          throw insertItemsErr;
        }
      }

      saveLocalQuoteMeta(
        [currentQuoteId, targetWorkId, fullUBQN, standardizedWorkUbqn, rawCoreUbqn],
        {
          quoteMode,
          displayTotal: quoteMode === 'PERCENTAGE' ? displayTotal : null,
          quoteItems: rawItemsForMetadata,
          notes,
          showTerms,
          termsData,
          date: quotationDateValue,
          firm: header.firm,
          subsidiary: header.subsidiary,
          division_id: resolvedDivisionId,
          subCategory: header.subCategory || null,
          client: header.client,
          division_display: header.division_display,
          department: header.department,
          address: header.address,
          subject: header.subject,
          reference: header.reference,
        }
      );

      setIsDirty(false);

      toast({
        title: isEditMode ? "Quotation Updated" : "Quotation Generated",
        description: `Successfully saved ${fullUBQN} and synced with Works Pipeline.`,
      });

      notifyDirectors({
        type: 'quotation_created',
        title: isEditMode ? 'Quotation Updated' : 'New Quotation Generated',
        message: isEditMode
          ? `${actorName} updated quotation for "${header.subject}" (UBQN: ${fullUBQN})`
          : `${actorName} generated a new quotation for "${header.subject}" (UBQN: ${fullUBQN})`,
        link: '/quotations',
        metadata: { ubqn: fullUBQN, subject: header.subject, actor: actorName },
      });

      navigate('/quotations');
    } catch (error: unknown) {
      console.error(error);
      toast({
        title: "Unable to save quotation",
        description: getReadableError(error) || (error instanceof Error ? error.message : typeof error === 'object' && error !== null ? JSON.stringify(error, null, 2) : String(error)),
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const isViewOnly = Boolean(id && !isEditMode);

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] md:h-screen bg-slate-100 font-sans overflow-hidden">
      {/* TOP APP HEADER */}
      <header className="h-14 bg-white border-b border-slate-200 px-4 flex items-center justify-between shrink-0 shadow-sm z-20">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/quotations')}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-blue-600 bg-slate-50 hover:bg-blue-50 px-3 py-1.5 rounded-lg border border-slate-200 transition-colors"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div className="h-4 w-px bg-slate-200" />
          <div className="flex items-center gap-2">
            <span className={cn(
              "px-2.5 py-1 text-[11px] font-black rounded-md tracking-wider uppercase flex items-center gap-1.5 shadow-xs",
              isViewOnly ? "bg-purple-100 text-purple-700 border border-purple-200" :
                isEditMode ? "bg-amber-100 text-amber-800 border border-amber-200" :
                  "bg-blue-100 text-blue-800 border border-blue-200"
            )}>
              {isViewOnly ? <Printer size={12} /> : isEditMode ? <Edit3 size={12} /> : <Plus size={12} />}
              {isViewOnly ? 'Reprint / Preview' : isEditMode ? 'Edit Quotation' : `New ${header.docType || 'Quotation'}`}
            </span>
            <span className="font-mono text-xs font-bold text-slate-800 hidden sm:inline-block">
              {header.ubqn ? buildCanonicalUbqn(header.ubqn, header.ubSection, header.docType) : 'Draft'}
            </span>
          </div>
        </div>

        {/* Center / Action Buttons */}
        <div className="flex items-center gap-2">
          {/* Mobile View Toggle */}
          {!isViewOnly && (
            <div className="flex lg:hidden bg-slate-100 p-0.5 rounded-lg border border-slate-200 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setMobileView('editor')}
                className={cn(
                  "px-3 py-1 rounded-md transition-all flex items-center gap-1",
                  mobileView === 'editor' ? "bg-white text-blue-700 shadow-xs font-bold" : "text-slate-600"
                )}
              >
                <Edit3 size={13} /> Editor
              </button>
              <button
                type="button"
                onClick={() => setMobileView('preview')}
                className={cn(
                  "px-3 py-1 rounded-md transition-all flex items-center gap-1",
                  mobileView === 'preview' ? "bg-white text-blue-700 shadow-xs font-bold" : "text-slate-600"
                )}
              >
                <Eye size={13} /> Preview
                <span className="bg-blue-100 text-blue-700 px-1 py-0.2 rounded-full text-[10px] font-black">
                  {rows.length}
                </span>
              </button>
            </div>
          )}

          {/* Desktop Focus Mode Toggle */}
          {!isViewOnly && (
            <button
              type="button"
              onClick={() => setIsFocusPreview(!isFocusPreview)}
              className="hidden lg:flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-lg transition-colors"
              title={isFocusPreview ? "Show Form Editor" : "Expand Document Preview"}
            >
              {isFocusPreview ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              <span>{isFocusPreview ? 'Split View' : 'Focus Preview'}</span>
            </button>
          )}

          {/* Quick Print Button */}
          <button
            type="button"
            onClick={isViewOnly ? handlePrintAndReload : () => handlePrint()}
            disabled={isLoadingQuote}
            className="flex items-center gap-1.5 text-xs font-bold bg-blue-700 hover:bg-blue-800 text-white px-3.5 py-1.5 rounded-lg shadow-xs transition-colors"
          >
            {isLoadingQuote ? <Loader2 size={13} className="animate-spin" /> : <Printer size={13} />}
            <span>Print PDF</span>
          </button>
        </div>
      </header>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* LEFT PANE: FORM BUILDER */}
        {(!id || isEditMode) && (
          <aside className={cn(
            "bg-white border-r border-slate-200 flex flex-col z-10 transition-all duration-200 shrink-0",
            // Desktop width
            isFocusPreview ? "hidden" : "w-full lg:w-[480px] xl:w-[540px]",
            // Mobile toggle
            mobileView === 'editor' ? "flex" : "hidden lg:flex"
          )}>
            {/* TABS NAVIGATION */}
            <div className="p-3 border-b border-slate-200 bg-slate-50/80 shrink-0">
              <div className="grid grid-cols-4 gap-1.5 bg-slate-200/80 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => scrollToSection('doc')}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all gap-0.5",
                    activeTab === 'doc'
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <Building2 size={14} />
                  <span className="text-[10px] tracking-tight">1. Firm</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('client')}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all gap-0.5",
                    activeTab === 'client'
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <UserCheck size={14} />
                  <span className="text-[10px] tracking-tight">2. Client</span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('items')}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all gap-0.5 relative",
                    activeTab === 'items'
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <Layers size={14} />
                  <span className="text-[10px] tracking-tight">3. Items</span>
                  <span className="absolute -top-1 -right-1 bg-blue-600 text-white rounded-full text-[9px] w-4 h-4 flex items-center justify-center font-bold">
                    {rows.length}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => scrollToSection('terms')}
                  className={cn(
                    "flex flex-col items-center justify-center py-2 px-1 rounded-lg text-xs font-bold transition-all gap-0.5",
                    activeTab === 'terms'
                      ? "bg-white text-blue-700 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  )}
                >
                  <FileText size={14} />
                  <span className="text-[10px] tracking-tight">4. Terms</span>
                </button>
              </div>
            </div>

            {/* TAB CONTENT (SCROLLABLE) */}
            <div onScroll={handleFormScroll} className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
              {isLoadingQuote ? (
                <div className="flex flex-col items-center justify-center py-24 text-slate-400">
                  <Loader2 className="animate-spin mb-3 text-blue-600" size={32} />
                  <p className="text-xs font-semibold text-slate-600">Loading quotation details...</p>
                </div>
              ) : (
                <>
                  {/* TAB 1: FIRM & DOCUMENT */}
                  <div id="section-doc" className="space-y-4 scroll-mt-4">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                          Company / Issuing Firm <span className="text-red-500">*</span>
                        </label>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setHeader({
                                ...header,
                                firm: 'URBANBUILD™',
                                subsidiary: ''
                              });
                              setIsDirty(true);
                            }}
                            className={cn(
                              "p-3 rounded-xl border text-left transition-all",
                              header.firm === 'URBANBUILD™'
                                ? "bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20"
                                : "bg-white border-slate-200 hover:bg-slate-50"
                            )}
                          >
                            <p className="font-bold text-xs text-blue-900">URBANBUILD™</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">Proprietorship • GSTIN: 05BSSPT...</p>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setHeader({
                                ...header,
                                firm: 'URBANBUILD™ Pvt. Ltd.',
                                subsidiary: 'Consultancy'
                              });
                              setIsDirty(true);
                            }}
                            className={cn(
                              "p-3 rounded-xl border text-left transition-all",
                              header.firm === 'URBANBUILD™ Pvt. Ltd.'
                                ? "bg-blue-50/70 border-blue-500 ring-2 ring-blue-500/20"
                                : "bg-white border-slate-200 hover:bg-slate-50"
                            )}
                          >
                            <p className="font-bold text-xs text-blue-900">URBANBUILD™ Pvt. Ltd.</p>
                            <p className="text-[10px] text-slate-500 mt-0.5">Private Limited • GSTIN: 05AADCU...</p>
                          </button>
                        </div>
                      </div>

                      {/* Subsidiary & Sector */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                            Subsidiary
                          </label>
                          <select
                            value={header.subsidiary}
                            onChange={e => {
                              const nextSub = e.target.value;
                              const nextDisabled = header.firm !== 'URBANBUILD™' && nextSub !== 'Consultancy';
                              setHeader({
                                ...header,
                                subsidiary: nextSub,
                                ...(nextDisabled ? { ubSection: '', subCategory: '' } : {})
                              });
                              setIsDirty(true);
                            }}
                            disabled={header.firm === 'URBANBUILD™'}
                            className="w-full border border-slate-200 p-2.5 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400 font-medium"
                          >
                            <option value="">Default (Consultancy)</option>
                            <option value="Consultancy">Consultancy</option>
                            <option value="Quest">Quest</option>
                            <option value="Laboratory">Laboratory</option>
                            <option value="Realty">Realty</option>
                            <option value="Infra">Infra</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                            UB Sector <span className="text-red-500">*</span>
                          </label>
                          <select
                            value={header.division_id}
                            onChange={e => {
                              const selected = divisions.find(d => d.id === e.target.value);
                              setHeader({
                                ...header,
                                division_id: e.target.value,
                                ubSection: selected?.code || '',
                                subCategory: ''
                              });
                              setIsDirty(true);
                            }}
                            disabled={isSectorDisabled}
                            className="w-full border border-slate-200 p-2.5 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-slate-50 disabled:bg-slate-100 disabled:text-slate-400 font-medium"
                          >
                            <option value="">Select UB Sector</option>
                            {divisions.map((d) => (
                              <option key={d.id} value={d.id}>{d.name} ({d.code === 'Ar' ? 'Arch' : d.code})</option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* RnB Subcategory */}
                      {header.ubSection === 'RnB' && (
                        <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl">
                          <label className="block text-[10px] font-black text-blue-800 uppercase tracking-widest mb-2">
                            RnB Sub-Type Selection <span className="text-red-500">*</span>
                          </label>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setHeader({ ...header, subCategory: 'Road' });
                                setIsDirty(true);
                              }}
                              className={cn(
                                "flex-1 py-2 text-xs font-bold rounded-lg border transition-all",
                                header.subCategory === 'Road'
                                  ? "bg-blue-600 text-white border-blue-600 shadow-sm"
                                  : "bg-white text-blue-700 border-blue-200 hover:bg-blue-100/50"
                              )}
                            >
                              ROAD
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setHeader({ ...header, subCategory: 'Bridge' });
                                setIsDirty(true);
                              }}
                              className={cn(
                                "flex-1 py-2 text-xs font-bold rounded-lg border transition-all",
                                header.subCategory === 'Bridge'
                                  ? "bg-cyan-600 text-white border-cyan-600 shadow-sm"
                                  : "bg-white text-cyan-700 border-cyan-200 hover:bg-cyan-100/50"
                              )}
                            >
                              BRIDGE
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Document Type & UBQN */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                            Document Type
                          </label>
                          <select
                            value={header.docType}
                            onChange={e => {
                              setHeader({ ...header, docType: e.target.value });
                              setIsDirty(true);
                            }}
                            className="w-full border border-blue-200 p-2.5 rounded-lg text-xs font-bold text-blue-700 focus:ring-2 focus:ring-blue-500 outline-none bg-blue-50/50"
                          >
                            <option value="Quotation">Quotation (Q)</option>
                            <option value="Tender">Tender (T)</option>
                            <option value="HR">HR (H)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1 flex items-center justify-between">
                            <span>UBQN <span className="text-red-500">*</span></span>
                            {header.ubqn && (
                              <span className="font-mono text-[10px] text-blue-600 font-bold lowercase">
                                preview: {buildCanonicalUbqn(header.ubqn, header.ubSection, header.docType)}
                              </span>
                            )}
                          </label>
                          <input
                            type="text"
                            placeholder="e.g. 101, 102/24"
                            value={header.ubqn}
                            onChange={e => {
                              setHeader({ ...header, ubqn: e.target.value });
                              setIsDirty(true);
                            }}
                            className="w-full border border-slate-200 p-2.5 rounded-lg text-xs font-semibold focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-slate-50"
                          />
                        </div>
                      </div>

                      {/* Quotation Date */}
                      <div>
                        <div className="flex justify-between items-center mb-1">
                          <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Quotation Date
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setHeader(prev => ({ ...prev, date: new Date().toISOString().split('T')[0] }));
                              setIsDirty(true);
                            }}
                            className="text-[10px] font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 bg-blue-50 px-2 py-0.5 rounded"
                          >
                            <Calendar size={11} /> Today
                          </button>
                        </div>
                        <input
                          type="date"
                          value={header.date}
                          onChange={e => {
                            setHeader({ ...header, date: e.target.value });
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none bg-slate-50"
                        />
                      </div>
                    </div>

                  {/* TAB 2: CLIENT & RECIPIENT */}
                  <div id="section-client" className="space-y-4 pt-6 border-t-2 border-slate-400 scroll-mt-4">

                      {/* Recipient Title */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Recipient Title
                          </label>
                          {getShorthand(header.client) && (
                            <span className="bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-black px-1.5 py-0.5 rounded">
                              {getShorthand(header.client)}
                            </span>
                          )}
                        </div>
                        <select
                          value={RECIPIENT_TITLE_OPTIONS.includes(header.client) ? header.client : (header.client ? '__OTHER__' : '')}
                          onChange={e => {
                            const val = e.target.value;
                            if (val === '__OTHER__') {
                              if (RECIPIENT_TITLE_OPTIONS.includes(header.client)) {
                                setHeader({ ...header, client: '' });
                              }
                            } else {
                              setHeader({ ...header, client: val });
                            }
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs font-medium outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">-- Select Title --</option>
                          {RECIPIENT_TITLE_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt} ({getShorthand(opt)})</option>
                          ))}
                          <option value="__OTHER__">Other / Custom Title</option>
                        </select>
                        {(!RECIPIENT_TITLE_OPTIONS.includes(header.client) || header.client === '') && (
                          <input
                            type="text"
                            placeholder="Enter Custom Recipient Title"
                            value={header.client}
                            onChange={e => {
                              setHeader({ ...header, client: e.target.value });
                              setIsDirty(true);
                            }}
                            className="w-full mt-2 border border-slate-200 p-2 rounded-lg text-xs outline-none bg-white focus:ring-2 focus:ring-blue-500"
                          />
                        )}
                      </div>

                      {/* Division Name */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Division Name
                          </label>
                          {getShorthand(header.division_display) && (
                            <span className="bg-blue-100 text-blue-800 border border-blue-200 text-[9px] font-black px-1.5 py-0.5 rounded">
                              {getShorthand(header.division_display)}
                            </span>
                          )}
                        </div>
                        <select
                          value={RECIPIENT_DIVISION_OPTIONS.includes(header.division_display) ? header.division_display : (header.division_display ? '__OTHER__' : '')}
                          onChange={e => {
                            const val = e.target.value;
                            if (val === '__OTHER__') {
                              if (RECIPIENT_DIVISION_OPTIONS.includes(header.division_display)) {
                                setHeader({ ...header, division_display: '' });
                              }
                            } else {
                              setHeader({ ...header, division_display: val });
                            }
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs font-medium outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">-- Select Division --</option>
                          {RECIPIENT_DIVISION_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt} ({getShorthand(opt)})</option>
                          ))}
                          <option value="__OTHER__">Other / Custom Division</option>
                        </select>
                        {(!RECIPIENT_DIVISION_OPTIONS.includes(header.division_display) || header.division_display === '') && (
                          <input
                            type="text"
                            placeholder="Enter Custom Division Name"
                            value={header.division_display}
                            onChange={e => {
                              setHeader({ ...header, division_display: e.target.value });
                              setIsDirty(true);
                            }}
                            className="w-full mt-2 border border-slate-200 p-2 rounded-lg text-xs outline-none bg-white focus:ring-2 focus:ring-blue-500"
                          />
                        )}
                      </div>

                      {/* Department */}
                      <div>
                        <div className="flex items-center justify-between mb-1">
                          <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Department
                          </label>
                          {getShorthand(header.department) && (
                            <span className="bg-emerald-100 text-emerald-800 border border-emerald-200 text-[9px] font-black px-1.5 py-0.5 rounded">
                              {getShorthand(header.department)}
                            </span>
                          )}
                        </div>
                        <select
                          value={RECIPIENT_DEPARTMENT_OPTIONS.includes(header.department) ? header.department : (header.department ? '__OTHER__' : '')}
                          onChange={e => {
                            const val = e.target.value;
                            if (val === '__OTHER__') {
                              if (RECIPIENT_DEPARTMENT_OPTIONS.includes(header.department)) {
                                setHeader({ ...header, department: '' });
                              }
                            } else {
                              setHeader({ ...header, department: val });
                            }
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs font-medium outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        >
                          <option value="">-- Select Department --</option>
                          {RECIPIENT_DEPARTMENT_OPTIONS.map(opt => (
                            <option key={opt} value={opt}>{opt} ({getShorthand(opt)})</option>
                          ))}
                          <option value="__OTHER__">Other / Custom Department</option>
                        </select>
                        {(!RECIPIENT_DEPARTMENT_OPTIONS.includes(header.department) || header.department === '') && (
                          <input
                            type="text"
                            placeholder="Enter Custom Department"
                            value={header.department}
                            onChange={e => {
                              setHeader({ ...header, department: e.target.value });
                              setIsDirty(true);
                            }}
                            className="w-full mt-2 border border-slate-200 p-2 rounded-lg text-xs outline-none bg-white focus:ring-2 focus:ring-blue-500"
                          />
                        )}
                      </div>

                      {/* Address */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                          Address / Location
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Lansdowne, Dehradun, Rishikesh"
                          value={header.address}
                          onChange={e => {
                            setHeader({ ...header, address: e.target.value });
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      {/* Subject with Quick Templates */}
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                            Quotation Subject <span className="text-red-500">*</span>
                          </label>
                        </div>
                        <textarea
                          rows={2}
                          placeholder="e.g. Preparation of Detailed Project Report (DPR) for..."
                          value={header.subject}
                          onChange={e => {
                            setHeader({ ...header, subject: e.target.value });
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      {/* Reference No */}
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 uppercase tracking-wider mb-1">
                          Reference No (Optional)
                        </label>
                        <input
                          type="text"
                          placeholder="e.g. Letter no. 1234/UB/2026"
                          value={header.reference}
                          onChange={e => {
                            setHeader({ ...header, reference: e.target.value });
                            setIsDirty(true);
                          }}
                          className="w-full border border-slate-200 p-2.5 rounded-lg text-xs outline-none bg-slate-50 focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>

                  {/* TAB 3: LINE ITEMS & PRICING */}
                  <div id="section-items" className="space-y-4 pt-6 border-t-2 border-slate-400 scroll-mt-4">
                      {/* Quotation Calculation Mode Selector */}
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                        <div className="flex items-center justify-between mb-2">
                          <label className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                            Pricing Calculation Mode
                          </label>
                          <span className="text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {quoteMode}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleQuoteModeChange('DETAIL')}
                            className={cn(
                              "py-2 px-1 text-center rounded-lg text-xs font-bold transition-all border",
                              quoteMode === 'DETAIL'
                                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                          >
                            Detailed (Rate×Qty)
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuoteModeChange('LUMPSUM')}
                            className={cn(
                              "py-2 px-1 text-center rounded-lg text-xs font-bold transition-all border",
                              quoteMode === 'LUMPSUM'
                                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                          >
                            Lumpsum
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuoteModeChange('PERCENTAGE')}
                            className={cn(
                              "py-2 px-1 text-center rounded-lg text-xs font-bold transition-all border",
                              quoteMode === 'PERCENTAGE'
                                ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                            )}
                          >
                            Percentage / Text
                          </button>
                        </div>
                      </div>

                      {/* Actions Bar: Add Item & Add Sub-Item */}
                      <div className="flex flex-wrap items-center justify-end gap-2 pt-1 pb-1">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setIsDirty(true);
                              setRows(prev => {
                                let maxMain = 0;
                                prev.forEach(r => {
                                  const match = String(r.sn || '').trim().match(/^(\d+)/);
                                  if (match) {
                                    const n = parseInt(match[1], 10);
                                    if (n > maxMain) maxMain = n;
                                  }
                                });
                                return [
                                  ...prev,
                                  {
                                    sn: String(maxMain + 1),
                                    particular: '',
                                    rate: 0,
                                    unit: quoteMode === 'LUMPSUM' ? 'Lumpsum' : '',
                                    qty: quoteMode === 'LUMPSUM' ? 1 : 0,
                                    amount: 0
                                  }
                                ];
                              });
                            }}
                            className="text-xs font-bold flex items-center gap-1.5 text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 px-3 py-1.5 rounded-lg transition-colors"
                          >
                            <Plus size={13} /> Add Item
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setIsDirty(true);
                              setRows(prev => {
                                let lastMain = 1;
                                prev.forEach(r => {
                                  const s = String(r.sn || '').trim();
                                  if (/^\d+$/.test(s)) {
                                    lastMain = parseInt(s, 10);
                                  } else {
                                    const m = s.match(/^(\d+)\./);
                                    if (m) lastMain = parseInt(m[1], 10);
                                  }
                                });
                                let maxSub = 0;
                                const prefix = `${lastMain}.`;
                                prev.forEach(r => {
                                  const s = String(r.sn || '').trim();
                                  if (s.startsWith(prefix)) {
                                    const subNum = parseInt(s.slice(prefix.length), 10);
                                    if (!isNaN(subNum) && subNum > maxSub) maxSub = subNum;
                                  }
                                });
                                return [
                                  ...prev,
                                  {
                                    sn: `${lastMain}.${maxSub + 1}`,
                                    particular: '',
                                    rate: 0,
                                    unit: quoteMode === 'LUMPSUM' ? 'Lumpsum' : '',
                                    qty: quoteMode === 'LUMPSUM' ? 1 : 0,
                                    amount: 0
                                  }
                                ];
                              });
                            }}
                            className="text-xs font-bold flex items-center gap-1.5 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 rounded-lg transition-colors"
                          >
                            <Plus size={13} /> Add Sub-Item
                          </button>
                        </div>
                      </div>

                      {/* Preset Picker Modal */}
                      {showPresetPicker && (
                        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl space-y-2 animate-in fade-in-50 duration-150">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-amber-900 uppercase tracking-wider flex items-center gap-1.5">
                              <Sparkles size={14} className="text-amber-600" /> Engineering Service Presets
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowPresetPicker(false)}
                              className="text-amber-700 hover:text-amber-900 p-1"
                            >
                              <X size={14} />
                            </button>
                          </div>
                          <div className="grid grid-cols-1 gap-1.5 max-h-56 overflow-y-auto pr-1">
                            {SERVICE_PRESETS.map((preset, idx) => (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => handleAddPreset(preset)}
                                className="text-left p-2 rounded-lg bg-white border border-amber-100 hover:border-amber-300 hover:bg-amber-100/40 transition-all flex items-start justify-between gap-2 group"
                              >
                                <div>
                                  <p className="text-xs font-bold text-slate-800 group-hover:text-amber-900">{preset.title}</p>
                                  <p className="text-[10px] text-slate-500 line-clamp-1">{preset.particular}</p>
                                </div>
                                <span className="text-[9px] font-bold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded shrink-0">
                                  + Add ({preset.unit})
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Line Item Cards */}
                      <div className="space-y-3">
                        {rows.map((row, index) => (
                          <div
                            key={index}
                            className="bg-slate-50/80 p-3.5 rounded-xl border border-slate-200 shadow-xs hover:border-blue-300 transition-all space-y-2.5"
                          >
                            {/* Card Top: SN & Actions */}
                            <div className="flex items-center justify-between">
                              <div className="flex items-center gap-2">
                                <span className="bg-slate-200 text-slate-700 text-[10px] font-black px-2 py-0.5 rounded">
                                  #{index + 1}
                                </span>
                                <input
                                  type="text"
                                  value={row.sn}
                                  placeholder="SN"
                                  onChange={e => updateRow(index, 'sn', e.target.value)}
                                  className="w-14 border border-slate-200 rounded px-1.5 py-0.5 text-xs font-bold text-center bg-white"
                                  title="Item Serial Number"
                                />
                              </div>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => handleMoveRow(index, 'up')}
                                  disabled={index === 0}
                                  className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                  title="Move Up"
                                >
                                  <ArrowUp size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleMoveRow(index, 'down')}
                                  disabled={index === rows.length - 1}
                                  className="p-1 rounded text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                  title="Move Down"
                                >
                                  <ArrowDown size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDuplicateRow(index)}
                                  className="p-1 rounded text-slate-400 hover:text-blue-600"
                                  title="Duplicate Item"
                                >
                                  <Copy size={13} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteRow(index)}
                                  className="p-1 rounded text-slate-400 hover:text-red-600"
                                  title="Delete Item"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </div>

                            {/* Description / Particulars */}
                            <div>
                              <textarea
                                rows={4}
                                placeholder="Service description / particulars..."
                                value={row.particular}
                                onChange={e => updateRow(index, 'particular', e.target.value)}
                                className="w-full min-h-[96px] border border-slate-200 p-2.5 rounded-lg text-xs bg-white focus:ring-2 focus:ring-blue-500 outline-none leading-relaxed"
                              />
                              {/* Quick Unit Chips */}
                              <div className="mt-1 flex flex-wrap gap-1 items-center">
                                <span className="text-[9px] text-slate-400 font-bold uppercase mr-1">Units:</span>
                                {COMMON_UNITS.map(u => (
                                  <button
                                    key={u}
                                    type="button"
                                    onClick={() => updateRow(index, 'unit', u)}
                                    className={cn(
                                      "text-[9px] px-1.5 py-0.5 rounded font-semibold transition-colors",
                                      row.unit === u
                                        ? "bg-blue-600 text-white"
                                        : "bg-slate-200/70 text-slate-600 hover:bg-slate-300"
                                    )}
                                  >
                                    {u}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Calculations Grid */}
                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 items-center">
                              {quoteMode !== 'PERCENTAGE' && (
                                <div>
                                  <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5">
                                    {quoteMode === 'LUMPSUM' ? 'Amount' : 'Rate (₹)'}
                                  </label>
                                  <input
                                    type="number"
                                    placeholder="0"
                                    value={row.rate || ''}
                                    onChange={e => updateRow(index, 'rate', e.target.value)}
                                    className="w-full border border-slate-200 p-1.5 rounded-md text-xs bg-white font-semibold text-slate-800"
                                  />
                                </div>
                              )}

                              <div>
                                <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5">Unit</label>
                                <input
                                  type="text"
                                  placeholder="e.g. Job, Km"
                                  value={row.unit}
                                  onChange={e => updateRow(index, 'unit', e.target.value)}
                                  className="w-full border border-slate-200 p-1.5 rounded-md text-xs bg-white font-semibold text-slate-800"
                                />
                              </div>

                              {quoteMode === 'PERCENTAGE' && (
                                <div className="sm:col-span-2">
                                  <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5">
                                    Amount / Formula Text
                                  </label>
                                  <input
                                    type="text"
                                    placeholder="e.g. 2.5% of Project Cost"
                                    value={row.amount || ''}
                                    onChange={e => updateRow(index, 'amount', e.target.value)}
                                    className="w-full border border-slate-200 p-1.5 rounded-md text-xs bg-white font-semibold text-slate-800"
                                  />
                                </div>
                              )}

                              {quoteMode === 'DETAIL' && (
                                <>
                                  <div>
                                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5">Quantity</label>
                                    <input
                                      type="number"
                                      placeholder="1"
                                      value={row.qty || ''}
                                      onChange={e => updateRow(index, 'qty', e.target.value)}
                                      className="w-full border border-slate-200 p-1.5 rounded-md text-xs bg-white font-semibold text-slate-800"
                                    />
                                  </div>

                                  <div>
                                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5 text-right">
                                      Subtotal
                                    </label>
                                    <div className="bg-blue-50/80 border border-blue-200 p-1.5 rounded-md text-xs font-black text-blue-800 text-right truncate">
                                      ₹{Number(row.amount || 0).toLocaleString('en-IN')}
                                    </div>
                                  </div>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Financial Summary Card */}
                      <div className="p-4 bg-slate-900 rounded-xl shadow-md border border-slate-800 text-white space-y-2 mt-4">
                        <div className="flex justify-between items-center text-xs text-slate-400 font-semibold uppercase tracking-wider">
                          <span>Base Amount</span>
                          <span className="font-mono text-white text-sm">
                            {quoteMode === 'PERCENTAGE' ? displayTotal : `₹${numericTotal.toLocaleString('en-IN')}`}
                          </span>
                        </div>
                        {quoteMode !== 'PERCENTAGE' && (
                          <>
                            <div className="flex justify-between items-center text-xs text-blue-400 font-semibold uppercase tracking-wider">
                              <div className="flex items-center gap-2">
                                <span>{gstIncluded ? 'GST (Already Included)' : 'GST (+18% In Works Flow)'}</span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGstIncluded(prev => !prev);
                                    setIsDirty(true);
                                  }}
                                  className={cn(
                                    "px-2 py-0.5 rounded text-[10px] font-bold transition-colors border",
                                    gstIncluded
                                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                      : "bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700"
                                  )}
                                >
                                  {gstIncluded ? 'GST Included ✓' : 'Mark GST Included'}
                                </button>
                              </div>
                              <span className="font-mono">
                                {gstIncluded ? '₹0' : `+ ₹${(numericTotal * 0.18).toLocaleString('en-IN')}`}
                              </span>
                            </div>
                            <div className="h-px bg-slate-800 my-1" />
                            <div className="flex justify-between items-center text-sm font-black">
                              <span className="uppercase text-slate-300">Total Work Value</span>
                              <span className="text-xl font-mono text-emerald-400">
                                ₹{(gstIncluded ? numericTotal : numericTotal * 1.18).toLocaleString('en-IN', { maximumFractionDigits: 0 })}
                              </span>
                            </div>
                            <p className="text-[10px] text-slate-400 italic">
                              In Words: <span className="text-slate-200 font-medium">{numberToWordsIndian(numericTotal)}</span>
                            </p>
                          </>
                        )}
                      </div>

                    </div>

                  {/* TAB 4: TERMS & CONDITIONS & NOTES */}
                  <div id="section-terms" className="space-y-4 pt-6 border-t-2 border-slate-400 scroll-mt-4">
                      {/* Terms & Conditions Toggle */}
                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between">
                        <div>
                          <p className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                            Include Terms & Conditions Page
                          </p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Adds Page 2 with Payment Stages & Official Bank Account
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setShowTerms(!showTerms);
                            setIsDirty(true);
                          }}
                          className={cn(
                            "relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out",
                            showTerms ? "bg-blue-600" : "bg-slate-300"
                          )}
                        >
                          <span
                            className={cn(
                              "pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-lg ring-0 transition duration-200 ease-in-out",
                              showTerms ? "translate-x-5" : "translate-x-0"
                            )}
                          />
                        </button>
                      </div>

                      {/* Payment Stages Editor */}
                      {showTerms && (
                        <div className="p-4 bg-blue-50/50 border border-blue-200 rounded-xl space-y-3">
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-black text-blue-900 uppercase tracking-wider">
                              Payment Stages
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setIsDirty(true);
                                setTermsData({
                                  ...termsData,
                                  stages: [...termsData.stages, { percentage: '10%', label: 'on next milestone.' }]
                                });
                              }}
                              className="text-[10px] font-bold text-blue-700 bg-white border border-blue-200 px-2 py-0.5 rounded shadow-xs hover:bg-blue-50"
                            >
                              + Add Stage
                            </button>
                          </div>
                          {termsData.stages.map((stage: { percentage: string; label: string }, i: number) => (
                            <div key={i} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={stage.percentage}
                                onChange={e => {
                                  const newStages = [...termsData.stages];
                                  newStages[i].percentage = e.target.value;
                                  setTermsData({ ...termsData, stages: newStages });
                                  setIsDirty(true);
                                }}
                                className="w-16 border border-slate-200 p-2 rounded-lg text-xs font-bold text-center bg-white"
                                placeholder="50%"
                              />
                              <input
                                type="text"
                                value={stage.label}
                                onChange={e => {
                                  const newStages = [...termsData.stages];
                                  newStages[i].label = e.target.value;
                                  setTermsData({ ...termsData, stages: newStages });
                                  setIsDirty(true);
                                }}
                                className="flex-1 border border-slate-200 p-2 rounded-lg text-xs bg-white"
                                placeholder="Stage description"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setIsDirty(true);
                                  setTermsData({
                                    ...termsData,
                                    stages: termsData.stages.filter((_: unknown, idx: number) => idx !== i)
                                  });
                                }}
                                className="p-1.5 text-slate-400 hover:text-red-500 rounded bg-white border border-slate-200"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Quotation Notes Editor */}
                      <div className="p-4 bg-yellow-50/50 border border-yellow-200 rounded-xl space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-yellow-900 uppercase tracking-wider">
                            Quotation Notes
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setNotes([...notes, '']);
                              setIsDirty(true);
                            }}
                            className="text-[10px] font-bold text-yellow-800 bg-white border border-yellow-200 px-2 py-0.5 rounded shadow-xs hover:bg-yellow-100"
                          >
                            + Add Note
                          </button>
                        </div>

                        {notes.map((note, i) => (
                          <div key={i} className="flex gap-2 items-center">
                            <span className="text-xs font-bold text-slate-400 w-4">{i + 1}.</span>
                            <input
                              type="text"
                              value={note}
                              onChange={e => {
                                const newNotes = [...notes];
                                newNotes[i] = e.target.value;
                                setNotes(newNotes);
                                setIsDirty(true);
                              }}
                              className="flex-1 border border-slate-200 p-2 rounded-lg text-xs bg-white"
                              placeholder="e.g. GST extra as applicable."
                            />
                            <button
                              type="button"
                              onClick={() => {
                                setNotes(notes.filter((_, idx) => idx !== i));
                                setIsDirty(true);
                              }}
                              className="p-1.5 text-slate-400 hover:text-red-500 rounded bg-white border border-slate-200"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        ))}
                      </div>

                      {/* Bank Account Details Card */}
                      {showTerms && (
                        <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
                          <span className="text-xs font-black text-slate-700 uppercase tracking-wider block mb-2">
                            Attached Bank Details (Auto-Selected)
                          </span>
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase">Bank</span>
                              <p className="font-bold text-slate-800">Indian Overseas Bank</p>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase">Branch</span>
                              <p className="font-bold text-slate-800">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Sahastradhara Rd, Dehradun' : 'Vasant Vihar'}
                              </p>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase">A/C Number</span>
                              <p className="font-mono font-bold text-blue-700">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? '386 902 000 000 099' : '055 202 000 00 1619'}
                              </p>
                            </div>
                            <div>
                              <span className="text-[10px] font-bold text-slate-400 uppercase">IFSC</span>
                              <p className="font-mono font-bold text-blue-700">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'IOBA0003869' : 'IOBA0000552'}
                              </p>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                </>
              )}
            </div>

            {/* STICKY FOOTER IN FORM */}
            <div className="p-3.5 border-t border-slate-200 bg-white shrink-0 shadow-lg space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-500">Quoted Total:</span>
                <span className="font-bold text-sm text-slate-900 font-mono">{displayTotal}</span>
              </div>
              <button
                type="button"
                onClick={handleGenerateAndSync}
                disabled={isSaving || isLoadingQuote}
                className="w-full bg-blue-700 hover:bg-blue-800 text-white py-2.5 px-4 rounded-xl flex justify-center items-center gap-2 font-bold text-xs shadow-md transition-all disabled:opacity-60"
              >
                {isSaving ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />}
                {isEditMode ? "Update Quotation" : "Generate & Save Quotation"}
              </button>
            </div>
          </aside>
        )}

        {/* RIGHT PANE: LIVE DOCUMENT CANVAS */}
        <main className={cn(
          "flex-1 bg-slate-200/90 flex flex-col items-center overflow-auto p-4 sm:p-6 min-w-0 transition-all",
          mobileView === 'preview' ? "flex" : "hidden lg:flex"
        )}>
          {/* Zoom & Document Toolbar */}
          <div className="sticky top-0 z-20 bg-white/95 backdrop-blur-sm border border-slate-300 rounded-xl shadow-sm px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 w-full max-w-[210mm] print:hidden mb-4">
            <div className="flex items-center gap-2">
              <span className="font-bold text-slate-400 uppercase text-[10px] tracking-wider">Zoom:</span>
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.max(0.4, Number((prev - 0.1).toFixed(2))))}
                className="p-1 rounded hover:bg-slate-100 text-slate-600"
                title="Zoom Out"
              >
                <ZoomOut size={14} />
              </button>
              <span className="font-mono text-xs font-bold w-12 text-center">{Math.round(zoomLevel * 100)}%</span>
              <button
                type="button"
                onClick={() => setZoomLevel(prev => Math.min(1.5, Number((prev + 0.1).toFixed(2))))}
                className="p-1 rounded hover:bg-slate-100 text-slate-600"
                title="Zoom In"
              >
                <ZoomIn size={14} />
              </button>
              <div className="h-3 w-[1px] bg-slate-300 mx-1" />
              <button
                type="button"
                onClick={() => setZoomLevel(1)}
                className="px-2 py-0.5 text-[10px] font-bold rounded hover:bg-slate-100 text-slate-600"
              >
                100%
              </button>
              <button
                type="button"
                onClick={() => setZoomLevel(0.85)}
                className="px-2 py-0.5 text-[10px] font-bold rounded hover:bg-slate-100 text-slate-600"
              >
                Fit
              </button>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                {showTerms ? '2 Pages' : '1 Page'}
              </span>
              {isViewOnly && (
                <button
                  type="button"
                  onClick={() => navigate(`/quotations/edit/${id}`, { state: { quoteMode, notes, showTerms, termsData } })}
                  className="px-2.5 py-1 bg-amber-50 text-amber-800 hover:bg-amber-100 font-bold text-xs rounded-md border border-amber-200 transition-colors flex items-center gap-1"
                >
                  <Edit3 size={12} /> Edit
                </button>
              )}
            </div>
          </div>

          {/* DOCUMENT RENDER WRAPPER */}
          {isLoadingQuote && id && !isEditMode ? (
            <div className="flex-1 flex flex-col items-center justify-center py-24 text-slate-500">
              <Loader2 className="animate-spin mb-3 text-blue-600" size={36} />
              <p className="text-sm font-bold text-slate-700">Loading quotation preview...</p>
            </div>
          ) : (
            <div className="w-full flex-1 overflow-x-auto flex flex-col items-center min-w-0 print:overflow-visible">
              <div
                style={{
                  transform: `scale(${zoomLevel})`,
                  transformOrigin: 'top center',
                  transition: 'transform 0.15s ease-out'
                }}
              >
                <div ref={componentRef} className="flex flex-col gap-8 print:gap-0 shrink-0 w-[210mm]">
                  {/* PAGE 1: LETTERHEAD QUOTATION */}
                  <div
                    className="bg-white shadow-2xl flex flex-col relative print:shadow-none"
                    style={{ width: '210mm', minHeight: '297mm', padding: '10mm 15mm' }}
                  >
                    {/* Header */}
                    <div className="flex justify-between items-center mb-1">
                      <div className="flex items-center gap-6">
                        <img src={logoPath} alt="Logo" className="w-24 object-contain" />
                        <div className="flex flex-col justify-center">
                          <h1 className="text-[28px] font-black text-[#1a3f85] tracking-tight leading-none mb-1.5">
                            {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? (
                              <>URBANBUILD<span className="text-[9px] font-bold align-top ml-0.5">TM</span> Pvt. Ltd.</>
                            ) : (
                              <>URBANBUILD<span className="text-[9px] font-bold align-top ml-0.5">TM</span></>
                            )}
                          </h1>
                          <p className="text-[#1a3f85] font-bold text-xs tracking-[0.25em] uppercase">
                            Design ◆ Consultancy ◆ Construction
                          </p>
                        </div>
                      </div>
                      <div className="text-right flex flex-col justify-center gap-1.5">
                        <p className="text-[10px] font-bold text-slate-600 uppercase tracking-wide">
                          GSTIN: {header.firm === 'URBANBUILD™' ? <span className="text-[#1a3f85]">05BSSPT0457K1Z4</span> : <span className="text-[#1a3f85] bg-blue-50 px-1.5 py-0.5 border border-blue-100 rounded-sm">05AADCU8305Q1ZW</span>}
                        </p>
                        <p className="text-sm font-bold text-slate-800 tracking-wider">
                          📞 {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? '9259002105' : '82917 22917'}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-col items-center justify-center text-center text-[10px] text-slate-600 border-b-[3px] border-[#1a3f85] pb-4 mb-6 leading-relaxed font-medium">
                      <p className="uppercase tracking-wide">
                        <span className="text-[#1a3f85] font-black mr-1">RO:</span>
                        {header.firm === 'URBANBUILD™ Pvt. Ltd.'
                          ? "500, Satya Vihar lane, Chakrata Road, Dehradun, 248001"
                          : "Bhaniyawala Tiraha, Jollygrant Dehradun, 248140"}
                      </p>
                      <p className="mt-1 tracking-widest text-[9px] font-semibold text-slate-500 uppercase">
                        Email: <span className="text-[#1a3f85] font-bold lowercase">consultancy@urbanbuild.co.in</span> &nbsp;|&nbsp; Website: <span className="text-[#1a3f85] font-bold lowercase">urbanbuild.co.in</span>
                      </p>
                    </div>

                    <div className="flex-1 flex flex-col">
                      {(() => {
                        const rowCount = sortedRows.length;
                        const isLight = rowCount <= 3;
                        const isMedium = rowCount <= 6;
                        const isHeavy = rowCount <= 10;

                        const mbSmall = isLight ? 'mb-2' : (isMedium ? 'mb-1.5' : 'mb-1');
                        const mbMed = isLight ? 'mb-4' : (isMedium ? 'mb-3' : (isHeavy ? 'mb-2' : 'mb-1'));
                        const mtMed = isLight ? 'mt-2' : (isMedium ? 'mt-1.5' : 'mt-1');
                        const footerGap = isLight ? 'space-y-8' : (isMedium ? 'space-y-6' : (isHeavy ? 'space-y-4' : 'space-y-2'));

                        const cellPadding = isLight ? 'py-2' : (isMedium ? 'py-1.5' : (isHeavy ? 'py-1' : 'py-0.5'));
                        const headPadding = isLight ? 'py-2' : (isMedium ? 'py-1.5' : 'py-1');

                        return (
                          <>
                            <div className={`flex justify-between font-bold text-[11px] ${mbMed} text-slate-800`}>
                              <p>L.N.: {(() => {
                                if (id && !isEditMode && originalUbqn) {
                                  return formatDisplayUbqn(originalUbqn, header.ubSection);
                                }
                                const typeChar = header.docType === 'Tender' ? 'T' : header.docType === 'HR' ? 'H' : 'Q';
                                if (!header.ubqn?.trim()) return `__ (${typeChar})- ____`;
                                return buildCanonicalUbqn(header.ubqn, header.ubSection, header.docType);
                              })()}</p>
                              <p>{header.date ? `Date: ${header.date.split('-').reverse().join('/')}` : ''}</p>
                            </div>

                            <div className={cn(mbMed, "text-xs font-semibold text-slate-900", isLight ? "leading-loose" : (isMedium ? "leading-relaxed" : "leading-tight"))}>
                              To,<br />
                              {header.client}<br />
                              {header.division_display}<br />
                              {header.department}<br />
                              {header.address}
                            </div>

                            <div className={`${mbSmall} text-[11px] font-bold uppercase text-slate-900`}>Sub: {header.subject}</div>
                            {header.reference?.trim() && (
                              <div className={`${mbSmall} text-[10.5px] font-semibold text-slate-700`}>Ref: {header.reference}</div>
                            )}

                            <div className={`${mbMed} text-xs text-slate-800 ${mtMed}`}>
                              <p>Respected Sir,</p>
                              <p className={`${isLight ? 'mt-1.5' : 'mt-0.5'} font-medium`}>With due regards, please find below the quotation for your perusal:</p>
                            </div>

                            <table className={`w-full border-collapse border border-slate-900 text-[11px] ${mbMed}`}>
                              <thead className="bg-slate-100 font-bold uppercase">
                                <tr>
                                  <th className={`border border-slate-900 ${headPadding} w-14 text-center`}>SN</th>
                                  <th className={`border border-slate-900 ${headPadding} px-2 text-left`}>Particulars</th>
                                  {quoteMode === 'LUMPSUM' || quoteMode === 'PERCENTAGE' ? (
                                    <>
                                      <th className={`border border-slate-900 ${headPadding} w-20 text-center`}>Unit</th>
                                      <th className={`border border-slate-900 ${headPadding} px-2 w-28 text-right`}>Amount</th>
                                    </>
                                  ) : (
                                    <>
                                      <th className={`border border-slate-900 ${headPadding} w-20 text-center`}>Rate</th>
                                      <th className={`border border-slate-900 ${headPadding} w-16 text-center`}>Unit</th>
                                      <th className={`border border-slate-900 ${headPadding} w-14 text-center`}>Qty</th>
                                      <th className={`border border-slate-900 ${headPadding} px-2 w-24 text-right`}>Amount</th>
                                    </>
                                  )}
                                </tr>
                              </thead>
                              <tbody>
                                {sortedRows.map((item, index) => {
                                  const snStr = (item.sn || '').toString();
                                  const isSubItem = snStr.includes('.');

                                  const formatVal = (val: string | number) => {
                                    const num = parseFloat(String(val));
                                    if (isNaN(num) || num === 0) return "-";
                                    return num.toLocaleString('en-IN');
                                  };

                                  return (
                                    <tr key={index}>
                                      <td className={`border border-slate-900 ${cellPadding} text-center align-top font-medium`}>{snStr || "-"}</td>
                                      <td className={`border border-slate-900 ${cellPadding} px-2 align-top whitespace-pre-wrap ${isLight ? 'leading-relaxed' : 'leading-tight'} ${isSubItem ? "pl-6" : "font-bold"}`}>
                                        {item.particular || "-"}
                                      </td>
                                      {quoteMode === 'LUMPSUM' || quoteMode === 'PERCENTAGE' ? (
                                        <>
                                          <td className={`border border-slate-900 ${cellPadding} text-center align-top`}>{item.unit || "-"}</td>
                                          <td className={`border border-slate-900 ${cellPadding} px-2 text-right align-top font-bold`}>
                                            {quoteMode === 'PERCENTAGE' ? (item.amount || "-") : (Number(item.amount) > 0 ? Number(item.amount).toLocaleString('en-IN') : "-")}
                                          </td>
                                        </>
                                      ) : (
                                        <>
                                          <td className={`border border-slate-900 ${cellPadding} text-center align-top`}>{formatVal(item.rate)}</td>
                                          <td className={`border border-slate-900 ${cellPadding} text-center align-top`}>{item.unit || "-"}</td>
                                          <td className={`border border-slate-900 ${cellPadding} text-center align-top`}>{formatVal(item.qty)}</td>
                                          <td className={`border border-slate-900 ${cellPadding} px-2 text-right align-top font-bold`}>
                                            {Number(item.amount) > 0 ? Number(item.amount).toLocaleString('en-IN') : "-"}
                                          </td>
                                        </>
                                      )}
                                    </tr>
                                  );
                                })}
                                <tr className="bg-slate-50 font-bold text-slate-900">
                                  <td colSpan={quoteMode === 'LUMPSUM' || quoteMode === 'PERCENTAGE' ? 3 : 5} className="border border-slate-900 py-1.5 px-2 text-right uppercase text-[9px] tracking-wider">Total Quoted Amount:</td>
                                  <td className="border border-slate-900 py-1.5 px-2 text-right">{displayTotal}</td>
                                </tr>
                              </tbody>
                            </table>

                            <div className={`${mbSmall} text-[10px] font-bold text-slate-800 italic uppercase`}>
                              Amount in words: {quoteMode === 'PERCENTAGE' ? displayTotal : numberToWordsIndian(numericTotal)}
                            </div>

                            <div className={`${mbMed} flex items-start gap-1`}>
                              <span className="text-[9px] font-bold underline italic text-slate-600 shrink-0">Note:</span>
                              <ol className="text-[9px] font-bold italic text-slate-600 list-decimal pl-3 m-0 space-y-0.5">
                                {notes.map((note, idx) => (
                                  note.trim() && <li key={idx} className="underline">{note}</li>
                                ))}
                                {showTerms && (
                                  <li className="underline">Conditions Attached.</li>
                                )}
                              </ol>
                            </div>

                            <div className={cn("mt-auto break-inside-avoid shrink-0", footerGap)}>
                              <div className="flex justify-end pr-4">
                                <div className="text-left flex flex-col items-start border-l-2 border-blue-100 pl-4">
                                  <p className="text-[10px] font-medium italic text-slate-500 mb-1">
                                    {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Sincerely,' : 'Yours sincerely,'}
                                  </p>
                                  <p className="font-black text-[12px] uppercase tracking-widest text-[#1a3f85] mb-2">
                                    For {header.firm}
                                  </p>
                                  <p className="font-bold text-[12px] text-slate-900 tracking-tight">
                                    {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Er. Anil Pangty' : 'Er. Naveen Kumar'}
                                  </p>
                                  <p className="text-[8px] font-black uppercase text-slate-400 tracking-widest mt-0.5">
                                    {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Executive Director' : 'Assistant Director (Consultancy)'}
                                  </p>
                                </div>
                              </div>

                              <div className="text-center pb-2">
                                <span className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-slate-50 rounded-full text-[7px] font-bold text-slate-400 uppercase tracking-widest border border-slate-100 shadow-sm">
                                  <svg className="w-3 h-3 text-green-500" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path></svg>
                                  This is a computer generated quote and does not require a physical signature
                                </span>
                              </div>
                            </div>
                          </>
                        );
                      })()}
                    </div>

                    <div className="absolute bottom-4 left-0 right-0 px-10">
                      <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-[7.5px] text-slate-400 font-medium tracking-wide">
                        <p>IT Applications by: <span className="font-bold text-slate-600">Aetroniq Digital & Automation Services</span></p>
                        <p>Powered by <span className="font-black text-slate-800">URBANBUILD™</span></p>
                      </div>
                    </div>
                  </div>

                  {/* PAGE 2: TERMS & CONDITIONS */}
                  {showTerms && (
                    <div
                      className="bg-white shadow-2xl flex flex-col relative print:shadow-none print:break-before-page"
                      style={{ width: '210mm', minHeight: '297mm', padding: '15mm' }}
                    >
                      <div className="flex justify-between items-center border-b-[3px] border-[#1a3f85] pb-4 mb-6">
                        <div className="flex items-center gap-6">
                          <img src={logoPath} alt="Logo" className="w-24 object-contain" />
                          <div className="flex flex-col justify-center">
                            <h1 className="text-[28px] font-black text-[#1a3f85] tracking-tight leading-none mb-1.5">
                              {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? (
                                <>URBANBUILD<span className="text-[9px] font-bold align-top ml-0.5">TM</span> Pvt. Ltd.</>
                              ) : (
                                <>URBANBUILD<span className="text-[9px] font-bold align-top ml-0.5">TM</span></>
                              )}
                            </h1>
                            <p className="text-[#1a3f85] font-bold text-xs tracking-[0.25em] uppercase">
                              Design ◆ Consultancy ◆ Construction
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="border-b-2 border-blue-800 pb-2 mb-8">
                        <h2 className="text-xl font-black text-blue-900 uppercase">Terms & Conditions</h2>
                      </div>

                      <div className="space-y-8 text-sm text-slate-800 leading-relaxed">
                        <section>
                          <h3 className="font-bold text-blue-800 border-b border-blue-100 mb-3 pb-1">1. Payment Schedule</h3>
                          <p className="mb-2">The professional fees shall be payable by the Client as per the following stages:</p>
                          <ul className="list-disc pl-6 space-y-2">
                            {termsData.stages.map((stage: { percentage: string; label: string }, i: number) => (
                              <li key={i} className="font-medium px-2 py-1 bg-blue-50/50 rounded">
                                <span className="font-bold text-blue-700">{stage.percentage}</span> {stage.label}
                              </li>
                            ))}
                          </ul>
                        </section>

                        <section>
                          <h3 className="font-bold text-blue-800 border-b border-blue-100 mb-3 pb-1">2. General Conditions</h3>
                          <ul className="list-disc pl-6 space-y-3">
                            <li>All government fees, statutory charges, approval fees, taxes, or levies, if applicable, shall be borne and paid by the Client and are not included in this quotation.</li>
                            <li>All payments made shall be non-refundable once the work has commenced.</li>
                            <li>This quotation shall remain valid for one (01) month from the date of issue unless modified in writing.</li>
                          </ul>
                        </section>

                        <section className="bg-slate-50 border border-slate-200 p-6 rounded-xl mt-8">
                          <h3 className="font-bold text-blue-900 uppercase tracking-wider mb-4 border-b border-slate-300 pb-2 flex items-center gap-2">
                            <span className="bg-blue-800 text-white p-1 rounded text-[10px]">FIX</span> Account Details
                          </h3>
                          <div className="grid grid-cols-2 gap-y-4 gap-x-8">
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter">Bank Name</p>
                              <p className="font-black text-slate-900">Indian Overseas Bank</p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter">Branch</p>
                              <p className="font-black text-slate-900 text-xs text-wrap">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Sahastradhara Road, Dehradun' : 'Vasant Vihar'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter">Account No</p>
                              <p className="font-black text-blue-800 text-lg tracking-wider">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? '386 902 000 000 099' : '055 202 000 00 1619'}
                              </p>
                            </div>
                            <div>
                              <p className="text-[10px] font-bold text-slate-500 uppercase tracking-tighter">IFSC No</p>
                              <p className="font-black text-blue-800 text-lg tracking-wider">
                                {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'IOBA0003869' : 'IOBA0000552'}
                              </p>
                            </div>
                          </div>
                        </section>
                      </div>

                      <div className="mt-auto pt-10">
                        <div className="flex justify-end pr-4 mb-2">
                          <div className="text-left flex flex-col items-start border-l-2 border-blue-100 pl-4">
                            <p className="text-[10px] font-medium italic text-slate-500 mb-1">
                              {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Sincerely,' : 'Yours sincerely,'}
                            </p>
                            <p className="font-black text-[12px] uppercase tracking-widest text-[#1a3f85] mb-2">
                              For {header.firm}
                            </p>
                            <p className="font-bold text-[12px] text-slate-900 tracking-tight">
                              {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Er. Anil Pangty' : 'Er. Naveen Kumar'}
                            </p>
                            <p className="text-[8px] font-black uppercase text-slate-400 tracking-widest mt-0.5">
                              {header.firm === 'URBANBUILD™ Pvt. Ltd.' ? 'Executive Director' : 'Assistant Director (Consultancy)'}
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="absolute bottom-4 left-0 right-0 px-10">
                        <div className="border-t border-slate-200 pt-2 flex justify-between items-center text-[7.5px] text-slate-400 font-medium tracking-wide">
                          <p>IT Applications by: <span className="font-bold text-slate-600">Aetroniq Digital & Automation Services</span></p>
                          <p>Powered by <span className="font-black text-slate-800">URBANBUILD™</span></p>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
