import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Fuel, Lock, Plus, Trash2 } from 'lucide-react';
import {
  TRANSPORT_MODES,
  MILEAGE_CAP,
  TransportLeg,
  emptyLeg,
  isPersonalVehicle,
  legAmount,
  setFuelPrice,
} from '@/lib/travelConfig';

interface Props {
  legs: TransportLeg[];
  onChange: (legs: TransportLeg[]) => void;
  fuelPrice: number;
  onFuelPriceChange: (price: number) => void;
  canEditRates: boolean;
}

export function ModeOfTransportCard({
  legs,
  onChange,
  fuelPrice,
  onFuelPriceChange,
  canEditRates,
}: Props) {
  const [priceDraft, setPriceDraft] = useState(String(fuelPrice));

  const update = (idx: number, patch: Partial<TransportLeg>) =>
    onChange(legs.map((l, i) => (i === idx ? { ...l, ...patch } : l)));

  const total = legs.reduce(
    (s, l) => s + legAmount(l, fuelPrice) + (l.mode === 'Car' ? Number(l.driverCharge) || 0 : 0),
    0
  );

  return (
    <Card className="shadow-sm">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
        <div>
          <CardTitle className="text-base">Mode of Transport</CardTitle>
          <CardDescription>
            Add each leg of the journey. Own Bike/Car is reimbursed by distance.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-2.5 py-1.5 text-xs self-start">
          <Fuel className="h-3.5 w-3.5 text-amber-600" />
          <span className="text-muted-foreground">Fuel price</span>
          {canEditRates ? (
            <>
              <Input
                type="number"
                min="1"
                value={priceDraft}
                onChange={(e) => setPriceDraft(e.target.value)}
                className="h-7 w-20 text-xs"
              />
              <Button
                type="button"
                size="sm"
                variant="secondary"
                className="h-7 px-2 text-xs"
                onClick={() => {
                  const p = Number(priceDraft);
                  if (p > 0) {
                    setFuelPrice(p);
                    onFuelPriceChange(p);
                  }
                }}
              >
                Set
              </Button>
            </>
          ) : (
            <strong>₹{fuelPrice}/L</strong>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {legs.map((leg, idx) => {
          const personal = isPersonalVehicle(leg);
          const canOwn = leg.mode === 'Bike' || leg.mode === 'Car';
          const km = (Number(leg.distanceKm) || 0) * (leg.roundTrip ? 2 : 1);

          return (
            <div key={idx} className="rounded-xl border p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">Leg {idx + 1}</span>
                {legs.length > 1 && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-rose-500"
                    onClick={() => onChange(legs.filter((_, i) => i !== idx))}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {TRANSPORT_MODES.map((m) => {
                  const Icon = m.icon;
                  const active = leg.mode === m.key;
                  return (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() =>
                        update(idx, {
                          mode: m.key,
                          ownVehicle: m.key === 'Bike' || m.key === 'Car' ? leg.ownVehicle : false,
                          driverCharge: m.key === 'Car' ? leg.driverCharge || '' : '',
                        })
                      }
                      className={`flex flex-col items-center gap-1 rounded-lg border px-2 py-2 transition-all ${
                        active
                          ? 'border-primary bg-primary/5 ring-2 ring-primary/20 font-semibold text-primary'
                          : 'border-border text-muted-foreground hover:bg-muted/50'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span className="text-[11px] whitespace-nowrap">{m.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {leg.mode === 'Custom' && (
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label className="text-xs">Custom Mode *</Label>
                    <Input
                      value={leg.customMode}
                      onChange={(e) => update(idx, { customMode: e.target.value })}
                      placeholder="e.g. Flight, Auto, Ferry"
                      className="h-8 text-xs"
                    />
                  </div>
                )}
                <div className="space-y-1.5">
                  <Label className="text-xs">From</Label>
                  <Input
                    value={leg.from}
                    onChange={(e) => update(idx, { from: e.target.value })}
                    placeholder="e.g. UB Office"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">To</Label>
                  <Input
                    value={leg.to}
                    onChange={(e) => update(idx, { to: e.target.value })}
                    placeholder="e.g. Site A"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              {canOwn && (
                <div className="flex items-center gap-2">
                  <Switch
                    id={`own-${idx}`}
                    checked={leg.ownVehicle}
                    onCheckedChange={(v) => update(idx, { ownVehicle: v })}
                  />
                  <Label htmlFor={`own-${idx}`} className="text-xs">
                    Own vehicle (personal reimbursement · {MILEAGE_CAP[leg.mode as 'Bike' | 'Car']} km/L cap)
                  </Label>
                </div>
              )}

              {personal ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Distance (km, one way) *</Label>
                    <Input
                      type="number"
                      min="0"
                      value={leg.distanceKm}
                      onChange={(e) => update(idx, { distanceKm: e.target.value })}
                      placeholder="0"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="flex items-center gap-2 h-8">
                    <Switch
                      id={`rt-${idx}`}
                      checked={leg.roundTrip}
                      onCheckedChange={(v) => update(idx, { roundTrip: v })}
                    />
                    <Label htmlFor={`rt-${idx}`} className="text-xs">
                      Round trip (×2)
                    </Label>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs flex items-center gap-1">
                      <Lock className="h-3 w-3" /> Reimbursable (auto)
                    </Label>
                    <div className="h-8 rounded-md border bg-muted/50 px-3 flex items-center text-xs font-semibold">
                      ₹{legAmount(leg, fuelPrice).toLocaleString('en-IN', { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <p className="sm:col-span-3 text-[11px] text-muted-foreground">
                    {km} km ÷ {MILEAGE_CAP[leg.mode as 'Bike' | 'Car']} km/L × ₹{fuelPrice}/L. This amount is
                    locked; only approvers can change it.
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5 sm:w-1/2">
                  <Label className="text-xs">Ticket / Fare Amount (₹)</Label>
                  <Input
                    type="number"
                    min="0"
                    step="0.01"
                    value={leg.amount}
                    onChange={(e) => update(idx, { amount: e.target.value })}
                    placeholder="0.00"
                    className="h-8 text-xs"
                  />
                </div>
              )}

              {leg.mode === 'Car' && (
                <div className="space-y-1.5 sm:w-1/2 pt-1">
                  <Label htmlFor={`driver-${idx}`} className="text-xs">
                    Driver Charge (₹) <span className="text-muted-foreground font-normal">(optional, if applicable)</span>
                  </Label>
                  <Input
                    id={`driver-${idx}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={leg.driverCharge || ''}
                    onChange={(e) => update(idx, { driverCharge: e.target.value })}
                    placeholder="0.00"
                    className="h-8 text-xs"
                  />
                </div>
              )}
            </div>
          );
        })}

        <div className="flex items-center justify-between pt-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8"
            onClick={() => onChange([...legs, emptyLeg()])}
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> Add Leg
          </Button>
          <span className="text-sm font-bold text-primary">
            Transport Total: ₹{total.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
