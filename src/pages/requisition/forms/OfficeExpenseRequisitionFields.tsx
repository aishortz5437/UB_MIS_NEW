import { ItemsRequisitionFields } from './ItemsRequisitionFields';
import type { RequisitionItemRow } from './DispatchRequisitionFields';

interface Props {
  formData: { purpose: string; start_date: string; travel_to: string };
  items: RequisitionItemRow[];
  subtotal: number;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onUpdateItems: (updater: (prev: RequisitionItemRow[]) => RequisitionItemRow[]) => void;
}

export function OfficeExpenseRequisitionFields(props: Props) {
  return <ItemsRequisitionFields reqType="Office Expense" customTypeName="" {...props} />;
}
