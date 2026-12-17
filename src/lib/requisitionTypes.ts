import {
  FileText,
  ShoppingBag,
  Coffee,
  PenTool,
  Sparkles,
  Truck,
  Plane,
  Tag,
  type LucideIcon,
} from 'lucide-react';

export type RequisitionTypeKey =
  | 'General'
  | 'Office Expense'
  | 'Pantry'
  | 'Stationary'
  | 'House Keeping'
  | 'Dispatch'
  | 'Travel'
  | 'Custom';

export interface RequisitionTypeConfig {
  key: RequisitionTypeKey;
  label: string;
  description: string;
  icon: LucideIcon;
  badgeClass: string;
}

export const REQUISITION_TYPES: RequisitionTypeConfig[] = [
  {
    key: 'General',
    label: 'General',
    description: 'Office or miscellaneous requisitions',
    icon: FileText,
    badgeClass: 'bg-slate-500/10 text-slate-700 border-slate-500/30 dark:text-slate-300',
  },
  {
    key: 'Office Expense',
    label: 'Office Expense',
    description: 'Office supplies & vendor payments',
    icon: ShoppingBag,
    badgeClass: 'bg-purple-500/10 text-purple-700 border-purple-500/30 dark:text-purple-400',
  },
  {
    key: 'Pantry',
    label: 'Pantry',
    description: 'Tea, coffee, snacks & pantry supplies',
    icon: Coffee,
    badgeClass: 'bg-emerald-500/10 text-emerald-700 border-emerald-500/30 dark:text-emerald-400',
  },
  {
    key: 'Stationary',
    label: 'Stationary',
    description: 'Paper, pens, printing & stationery',
    icon: PenTool,
    badgeClass: 'bg-sky-500/10 text-sky-700 border-sky-500/30 dark:text-sky-400',
  },
  {
    key: 'House Keeping',
    label: 'Housekeeping',
    description: 'Cleaning & facility maintenance',
    icon: Sparkles,
    badgeClass: 'bg-amber-500/10 text-amber-700 border-amber-500/30 dark:text-amber-400',
  },
  {
    key: 'Dispatch',
    label: 'Dispatch',
    description: 'Courier, parcel & logistics',
    icon: Truck,
    badgeClass: 'bg-indigo-500/10 text-indigo-700 border-indigo-500/30 dark:text-indigo-400',
  },
  {
    key: 'Travel',
    label: 'Travel',
    description: 'Outstation trips, site visits & conveyance',
    icon: Plane,
    badgeClass: 'bg-blue-500/10 text-blue-700 border-blue-500/30 dark:text-blue-400',
  },
  {
    key: 'Custom',
    label: 'Custom Type',
    description: 'Specify your own requisition category',
    icon: Tag,
    badgeClass: 'bg-rose-500/10 text-rose-700 border-rose-500/30 dark:text-rose-400',
  },
];

const TYPE_PREFIX_REGEX = /^\[([^\]]+)\]\s*/;

export function parseRequisitionPurpose(rawPurpose?: string): {
  type: RequisitionTypeKey;
  customTypeName?: string;
  cleanPurpose: string;
} {
  const text = rawPurpose || '';
  const match = text.match(TYPE_PREFIX_REGEX);
  if (match) {
    const tag = match[1].trim();
    const matchedKey = REQUISITION_TYPES.find(
      (t) => t.key !== 'Custom' && t.key.toLowerCase() === tag.toLowerCase()
    )?.key;
    if (matchedKey) {
      return {
        type: matchedKey,
        cleanPurpose: text.replace(TYPE_PREFIX_REGEX, '').trim(),
      };
    }
    return {
      type: 'Custom',
      customTypeName: tag === 'Custom' ? '' : tag,
      cleanPurpose: text.replace(TYPE_PREFIX_REGEX, '').trim(),
    };
  }
  return {
    type: 'Travel',
    cleanPurpose: text,
  };
}

export function formatRequisitionPurpose(
  type: RequisitionTypeKey,
  purpose: string,
  customTypeName?: string
): string {
  const clean = purpose.replace(TYPE_PREFIX_REGEX, '').trim();
  const tag = type === 'Custom' && customTypeName?.trim() ? customTypeName.trim() : type;
  return `[${tag}] ${clean}`;
}

export function getRequisitionTypeConfig(type: RequisitionTypeKey): RequisitionTypeConfig {
  return REQUISITION_TYPES.find((t) => t.key === type) || REQUISITION_TYPES[0];
}

const PARENT_TAG_REGEX = /^\[Parent:([^\]]+)\]\s*/i;

export function parseParentTag(remarks?: string): {
  parentId: string | null;
  cleanRemarks: string;
} {
  const text = remarks || '';
  const match = text.match(PARENT_TAG_REGEX);
  if (match) {
    return {
      parentId: match[1].trim(),
      cleanRemarks: text.replace(PARENT_TAG_REGEX, '').trim(),
    };
  }
  return { parentId: null, cleanRemarks: text };
}

export function formatParentTag(parentId: string | null, remarks: string): string {
  const clean = remarks.replace(PARENT_TAG_REGEX, '').trim();
  if (!parentId) return clean;
  return clean ? `[Parent:${parentId}] ${clean}` : `[Parent:${parentId}]`;
}
