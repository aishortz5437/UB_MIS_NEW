import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Plus, Trash2 } from 'lucide-react';
import { RequisitionTypeKey } from '@/lib/requisitionTypes';
import type { RequisitionItemRow } from './DispatchRequisitionFields';

interface ItemsRequisitionFieldsProps {
  reqType: RequisitionTypeKey;
  customTypeName: string;
  formData: {
    purpose: string;
    start_date: string;
    travel_to: string;
  };
  items: RequisitionItemRow[];
  subtotal: number;
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
  onUpdateItems: (updater: (prev: RequisitionItemRow[]) => RequisitionItemRow[]) => void;
}

export function ItemsRequisitionFields({
  reqType,
  customTypeName,
  formData,
  items,
  subtotal,
  onChange,
  onUpdateItems,
}: ItemsRequisitionFieldsProps) {
  const itemPlaceholder =
    reqType === 'Pantry'
      ? 'e.g. Fortune Sugar'
      : reqType === 'Stationary'
      ? 'e.g. A4 Paper Ream'
      : reqType === 'House Keeping'
      ? 'e.g. Floor Cleaner'
      : reqType === 'Office Expense'
      ? 'e.g. Printer Cartridge'
      : 'e.g. Item / Service Name';

  const qtyPlaceholder =
    reqType === 'Pantry'
      ? 'e.g. 1 kg'
      : reqType === 'Stationary'
      ? 'e.g. 5 Packs'
      : reqType === 'House Keeping'
      ? 'e.g. 2 Liters'
      : reqType === 'Office Expense'
      ? 'e.g. 1 Pc'
      : 'e.g. 1 Unit';

  return (
    <>
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {reqType === 'Custom' && customTypeName.trim()
              ? `${customTypeName.trim()} Details`
              : `${reqType} Details`}
          </CardTitle>
          <CardDescription>
            Enter what is needed, the required date, and location or vendor.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="purpose">Item / Purpose *</Label>
            <Input
              id="purpose"
              name="purpose"
              required
              value={formData.purpose}
              onChange={onChange}
              placeholder={
                reqType === 'Pantry'
                  ? 'e.g. Tea, coffee, milk & snacks for office'
                  : reqType === 'Stationary'
                  ? 'e.g. A4 paper reams, pens & folders'
                  : reqType === 'House Keeping'
                  ? 'e.g. Cleaning supplies & floor disinfectant'
                  : 'Describe what is required'
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="start_date">Required Date *</Label>
            <Input
              type="date"
              id="start_date"
              name="start_date"
              required
              value={formData.start_date}
              onChange={onChange}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="travel_to">Location / Vendor</Label>
            <Input
              id="travel_to"
              name="travel_to"
              value={formData.travel_to}
              onChange={onChange}
              placeholder="e.g. UB Office"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="shadow-sm">
        <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Items Required</CardTitle>
            <CardDescription>Add items, quantities, amounts, and remarks.</CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 self-start sm:self-auto"
            onClick={() =>
              onUpdateItems((prev) => [
                ...prev,
                { description: '', qty: '', location: '', amount: '', remarks: '' },
              ])
            }
          >
            <Plus className="h-3.5 w-3.5 mr-1" />
            Add Item
          </Button>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/50 border-b text-xs text-muted-foreground">
                  <th className="py-2 px-2 text-center w-10">#</th>
                  <th className="py-2 px-2 text-left">Item Description</th>
                  <th className="py-2 px-2 text-left w-28">Req. Qty</th>
                  <th className="py-2 px-2 text-right w-28">Amount (₹)</th>
                  <th className="py-2 px-2 text-left">Remarks</th>
                  <th className="py-2 px-2 w-10" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {items.map((row, idx) => (
                  <tr key={idx}>
                    <td className="p-1.5 text-center text-xs text-muted-foreground font-mono">
                      {idx + 1}
                    </td>
                    <td className="p-1.5">
                      <Input
                        value={row.description}
                        onChange={(e) =>
                          onUpdateItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, description: e.target.value } : r
                            )
                          )
                        }
                        placeholder={itemPlaceholder}
                        className="h-8 text-xs"
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        value={row.qty}
                        onChange={(e) =>
                          onUpdateItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, qty: e.target.value } : r))
                          )
                        }
                        placeholder={qtyPlaceholder}
                        className="h-8 text-xs"
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        value={row.amount}
                        onChange={(e) =>
                          onUpdateItems((prev) =>
                            prev.map((r, i) => (i === idx ? { ...r, amount: e.target.value } : r))
                          )
                        }
                        placeholder="0"
                        className="h-8 text-xs text-right"
                      />
                    </td>
                    <td className="p-1.5">
                      <Input
                        value={row.remarks}
                        onChange={(e) =>
                          onUpdateItems((prev) =>
                            prev.map((r, i) =>
                              i === idx ? { ...r, remarks: e.target.value } : r
                            )
                          )
                        }
                        placeholder="Optional"
                        className="h-8 text-xs"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      {items.length > 1 && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-7 w-7 text-rose-500 hover:text-rose-700"
                          onClick={() => onUpdateItems((prev) => prev.filter((_, i) => i !== idx))}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-end gap-4 pt-2 border-t text-sm">
            <span className="text-xs text-muted-foreground">
              Items Total: <strong>₹{subtotal.toLocaleString('en-IN')}</strong>
            </span>
            <span className="font-bold text-primary">
              Grand Total: ₹{subtotal.toLocaleString('en-IN')}
            </span>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
