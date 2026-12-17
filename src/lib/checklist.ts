import { parseEstablishedUbqn } from '@/lib/utils';
import type { Work } from '@/types/database';

export interface ChecklistTemplateItem {
  id: number;
  label: string;
  group?: string;
}

export const CHECKLIST_TEMPLATES: Record<string, ChecklistTemplateItem[]> = {
  "Road": [
    { id: 22, label: "Lane", group: "Technical" },
    { id: 23, label: "Concern AE/JE", group: "Technical" },
    { id: 1, label: "Survey", group: "Technical" },
    { id: 2, label: "Site Data / Photograph", group: "Technical" },
    { id: 3, label: "Site Testing (CBR/FWD/BBD/NSV)", group: "Technical" },
    { id: 4, label: "L - Section & Cross - Section / Geometric Design", group: "Technical" },
    { id: 5, label: "Plan", group: "Technical" },
    { id: 6, label: "Geology & Hydrology", group: "Technical" },
    { id: 7, label: "Alignment Report", group: "Technical" },
    { id: 8, label: "Crust / Overlay Design", group: "Technical" },
    { id: 10, label: "Necessary Drawings", group: "Technical" },
    { id: 11, label: "Costing & Estimation", group: "Technical" },
    { id: 12, label: "Report/DPR Formatting", group: "Technical" },
    { id: 13, label: "Report/Drawing/DPR Printing", group: "Technical" },
    { id: 26, label: "Quotation", group: "Administrative" },
    { id: 29, label: "Supply Order/Work Order/MOU", group: "Administrative" },
    { id: 14, label: "Forwarding", group: "Administrative" },
    { id: 31, label: "Invoice / HR", group: "Administrative" },
    { id: 15, label: "Submission", group: "Administrative" },
    { id: 16, label: "Bill/Payment Received", group: "Administrative" },
    { id: 17, label: "Voucher", group: "Administrative" },
    { id: 18, label: "Experience Certificate", group: "Administrative" }
  ],
  "Bridge": [
    { id: 21, label: "Span", group: "Technical" }, { id: 22, label: "Lane", group: "Technical" }, { id: 23, label: "Concern AE/JE", group: "Technical" },
    { id: 1, label: "Survey", group: "Technical" }, { id: 2, label: "Site Data/Photographs", group: "Technical" }, { id: 3, label: "Survey Drawings", group: "Technical" },
    { id: 4, label: "Geology", group: "Technical" }, { id: 5, label: "Site Selection Report", group: "Technical" }, { id: 6, label: "Geotech", group: "Technical" },
    { id: 7, label: "Hydrology", group: "Technical" }, { id: 8, label: "GAD", group: "Technical" }, { id: 9, label: "PPR", group: "Technical" },
    { id: 10, label: "Superstructure Design & Drawing", group: "Technical" },
    { id: 11, label: "Substructure Design & Drawing", group: "Technical" },
    { id: 12, label: "Vetting", group: "Technical" }, { id: 13, label: "Estimation", group: "Technical" },
    { id: 14, label: "DPR formatting", group: "Technical" }, { id: 15, label: "DPR Printing / Report", group: "Technical" },
    { id: 26, label: "Quotation", group: "Administrative" },
    { id: 29, label: "Supply Order/Work Order/MOU", group: "Administrative" },
    { id: 16, label: "Forwarding", group: "Administrative" },
    { id: 18, label: "Invoice / HR", group: "Administrative" },
    { id: 17, label: "Submission", group: "Administrative" },
    { id: 19, label: "Bill/Payment Received", group: "Administrative" },
    { id: 20, label: "Voucher", group: "Administrative" },
    { id: 25, label: "Experience Certificate", group: "Administrative" }
  ],
  "Arch": [
    { id: 23, label: "Concern AE/JE", group: "Technical" },
    { id: 2, label: "Survey", group: "Technical" },
    { id: 18, label: "Site Layout", group: "Technical" },
    { id: 1, label: "Site Data/Photographs", group: "Technical" },
    { id: 3, label: "Conceptual Planning", group: "Technical" },
    { id: 6, label: "Geotech Report", group: "Technical" },
    { id: 4, label: "Geology", group: "Technical" },
    { id: 5, label: "Architectural Drawings", group: "Technical" },
    { id: 19, label: "3D", group: "Technical" },
    { id: 7, label: "Structural Drawings & DBR", group: "Technical" },
    { id: 8, label: "Vetting", group: "Technical" },
    { id: 9, label: "Cost Estimation", group: "Technical" },
    { id: 10, label: "DPR Formatting", group: "Technical" },
    { id: 11, label: "DPR Printing", group: "Technical" },
    { id: 26, label: "Quotation", group: "Administrative" },
    { id: 29, label: "Supply Order/Work Order/MOU", group: "Administrative" },
    { id: 12, label: "Forwarding", group: "Administrative" },
    { id: 14, label: "Invoice / HR", group: "Administrative" },
    { id: 13, label: "Submission", group: "Administrative" },
    { id: 15, label: "Bill/Payment Received", group: "Administrative" },
    { id: 16, label: "Voucher", group: "Administrative" },
    { id: 17, label: "Experience Certificate", group: "Administrative" }
  ],
  "Ens": [
    { id: 23, label: "Concern AE/JE", group: "Technical" },
    { id: 1, label: "Quotation Notice", group: "Technical" }, { id: 2, label: "Quotations (ALL 3)", group: "Technical" }, { id: 3, label: "Quotation Acceptance Letter", group: "Technical" },
    { id: 4, label: "Supply order/Work order/MOU", group: "Technical" }, { id: 5, label: "Survey", group: "Technical" }, { id: 6, label: "Site Data / Photograph", group: "Technical" },
    { id: 7, label: "REA Check List", group: "Technical" }, { id: 8, label: "Bridge Category", group: "Technical" }, { id: 9, label: "Bridge Map", group: "Technical" },
    { id: 10, label: "Public Consultation", group: "Technical" }, { id: 11, label: "No. of Bridge", group: "Technical" }, { id: 12, label: "Report / Printing", group: "Technical" },
    { id: 26, label: "Quotation", group: "Administrative" },
    { id: 29, label: "Supply Order/Work Order/MOU", group: "Administrative" },
    { id: 13, label: "Forwarding", group: "Administrative" },
    { id: 14, label: "Invoice / HR", group: "Administrative" },
    { id: 17, label: "Submission", group: "Administrative" },
    { id: 18, label: "Bill/Payment Received", group: "Administrative" },
    { id: 19, label: "Voucher", group: "Administrative" },
    { id: 20, label: "Experience Certificate", group: "Administrative" }
  ],
  "WRE": [
    { id: 23, label: "Concern AE/JE", group: "Technical" },
    { id: 1, label: "Site Data/Photographs", group: "Technical" },
    { id: 2, label: "Survey", group: "Technical" },
    { id: 3, label: "Hydrology", group: "Technical" },
    { id: 4, label: "Geology", group: "Technical" },
    { id: 5, label: "Hydraulic Design & Drawings", group: "Technical" },
    { id: 6, label: "Geotech", group: "Technical" },
    { id: 7, label: "Structural Drawings/DBR", group: "Technical" },
    { id: 8, label: "Vetting", group: "Technical" },
    { id: 9, label: "Cost Estimation", group: "Technical" },
    { id: 10, label: "DPR formatting", group: "Technical" },
    { id: 11, label: "DPR Printing", group: "Technical" },
    { id: 26, label: "Quotation", group: "Administrative" },
    { id: 29, label: "Supply Order/Work Order/MOU", group: "Administrative" },
    { id: 12, label: "Forwarding", group: "Administrative" },
    { id: 14, label: "Invoice / HR", group: "Administrative" },
    { id: 13, label: "Submission", group: "Administrative" },
    { id: 15, label: "Bill/Payment Received", group: "Administrative" },
    { id: 16, label: "Voucher", group: "Administrative" },
    { id: 17, label: "Experience Certificate", group: "Administrative" }
  ]
};

const NON_CHECKABLE_LABELS = new Set(['Concern AE/JE', 'Span', 'Lane']);

export function getActiveChecklistParticulars(work: Work | null | undefined): ChecklistTemplateItem[] {
  if (!work) return CHECKLIST_TEMPLATES["Road"];
  const sub = work.subcategory;
  const divCode = work.division?.code?.toUpperCase() || "";
  const divName = work.division?.name || "";
  const ubqnSector = parseEstablishedUbqn(work.ubqn).sector;
  if (sub === 'Road') return CHECKLIST_TEMPLATES["Road"];
  if (sub === 'Bridge') return CHECKLIST_TEMPLATES["Bridge"];
  if (sub === 'Arch' || divCode === 'ARCH' || divCode === 'BTP' || divName.includes("Building") || divName.includes("Architecture") || ubqnSector === 'ARCH') return CHECKLIST_TEMPLATES["Arch"];
  if (sub === 'Ens' || divCode === 'ENS' || divName.includes("Environment") || divName.includes("Sustainability") || ubqnSector === 'ENS') return CHECKLIST_TEMPLATES["Ens"];
  if (sub === 'WRE' || divCode === 'WRE' || divName.includes("Water Resource") || ubqnSector === 'WRE') return CHECKLIST_TEMPLATES["WRE"];
  return CHECKLIST_TEMPLATES["Road"];
}

export function getTechnicalChecklistProgress(work: Work): number {
  const particulars = getActiveChecklistParticulars(work);
  const technicalItems = particulars.filter(
    item => item.group === 'Technical' && !NON_CHECKABLE_LABELS.has(item.label)
  );
  const applicableItems = technicalItems.filter(
    item => work.checklist?.[item.id]?.status !== 'na'
  );
  if (applicableItems.length === 0) return 0;
  const completed = applicableItems.filter(
    item => work.checklist?.[item.id]?.status === 'checked'
  ).length;
  return Math.round((completed / applicableItems.length) * 100);
}
