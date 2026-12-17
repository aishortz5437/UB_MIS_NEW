import { Bike, Car, Bus, TrainFront, CarTaxiFront, Tag, type LucideIcon } from 'lucide-react';

export type TransportMode = 'Bike' | 'Car' | 'Bus' | 'Train' | 'Taxi' | 'Custom';

export const TRANSPORT_MODES: { key: TransportMode; label: string; icon: LucideIcon }[] = [
  { key: 'Bike', label: 'Bike', icon: Bike },
  { key: 'Car', label: 'Car', icon: Car },
  { key: 'Bus', label: 'Bus', icon: Bus },
  { key: 'Train', label: 'Train', icon: TrainFront },
  { key: 'Taxi', label: 'Taxi / Cab', icon: CarTaxiFront },
  { key: 'Custom', label: 'Custom', icon: Tag },
];

/** Mileage caps (km per litre) for personal vehicle reimbursement. */
export const MILEAGE_CAP: Record<'Bike' | 'Car', number> = {
  Bike: 45,
  Car: 18,
};

const FUEL_PRICE_KEY = 'ub_fuel_price_per_litre';
export const DEFAULT_FUEL_PRICE = 105;

/** Central fuel price setting (₹/litre), updatable by Admin / Director. */
export function getFuelPrice(): number {
  const stored = Number(localStorage.getItem(FUEL_PRICE_KEY));
  return Number.isFinite(stored) && stored > 0 ? stored : DEFAULT_FUEL_PRICE;
}

export function setFuelPrice(price: number) {
  localStorage.setItem(FUEL_PRICE_KEY, String(price));
}

export interface TransportLeg {
  mode: TransportMode;
  customMode: string;
  ownVehicle: boolean;
  from: string;
  to: string;
  distanceKm: string;
  roundTrip: boolean;
  amount: string;
  driverCharge?: string;
}

export const emptyLeg = (): TransportLeg => ({
  mode: 'Bus',
  customMode: '',
  ownVehicle: false,
  from: '',
  to: '',
  distanceKm: '',
  roundTrip: false,
  amount: '',
  driverCharge: '',
});

export function isPersonalVehicle(leg: TransportLeg) {
  return leg.ownVehicle && (leg.mode === 'Bike' || leg.mode === 'Car');
}

export function calcPersonalAmount(leg: TransportLeg, fuelPrice: number): number {
  if (!isPersonalVehicle(leg)) return 0;
  const km = (Number(leg.distanceKm) || 0) * (leg.roundTrip ? 2 : 1);
  const cap = MILEAGE_CAP[leg.mode as 'Bike' | 'Car'];
  return Math.round((km / cap) * fuelPrice * 100) / 100;
}

export function legAmount(leg: TransportLeg, fuelPrice: number): number {
  return isPersonalVehicle(leg) ? calcPersonalAmount(leg, fuelPrice) : Number(leg.amount) || 0;
}

/** Long-distance modes go to Bus/Train; local modes go to Local Conveyance. */
export function legBucket(leg: TransportLeg): 'transport' | 'local' {
  if (leg.mode === 'Bus' || leg.mode === 'Train' || isPersonalVehicle(leg)) return 'transport';
  return 'local';
}

export function summarizeLegs(legs: TransportLeg[], fuelPrice: number): string {
  return legs
    .filter((l) => legAmount(l, fuelPrice) > 0 || (l.mode === 'Car' && Number(l.driverCharge) > 0) || l.from || l.to)
    .map((l, i) => {
      const mode = l.mode === 'Custom' ? l.customMode || 'Custom' : l.mode;
      const own = isPersonalVehicle(l)
        ? ` (Own, ${(Number(l.distanceKm) || 0) * (l.roundTrip ? 2 : 1)} km @ ${MILEAGE_CAP[l.mode as 'Bike' | 'Car']} km/L, ₹${fuelPrice}/L)`
        : '';
      const route = l.from || l.to ? ` ${l.from || '?'}→${l.to || '?'}` : '';
      const driver = l.mode === 'Car' && Number(l.driverCharge) > 0 ? ` + Driver ₹${Number(l.driverCharge)}` : '';
      return `${i + 1}. ${mode}${own}${route} - ₹${legAmount(l, fuelPrice)}${driver}`;
    })
    .join(' | ');
}

const KNOWN_MODES: TransportMode[] = ['Bike', 'Car', 'Bus', 'Train', 'Taxi'];

/** Parses leg summaries created by `summarizeLegs` back into editable `TransportLeg[]` and trailing note. */
export function parseTransportLegsFromSummary(raw?: string | null): {
  legs: TransportLeg[];
  note: string;
} {
  if (!raw || !raw.trim()) return { legs: [], note: '' };
  const parts = raw.split(/\s*\|\s*/).filter(Boolean);
  const legs: TransportLeg[] = [];
  const notes: string[] = [];

  for (const part of parts) {
    if (/^Note:\s*/i.test(part)) {
      notes.push(part.replace(/^Note:\s*/i, '').trim());
      continue;
    }
    const m = part.match(
      /^\d+\.\s+(.+?)(?:\s+\(Own,\s*([\d.]+)\s*km[^)]*\))?(?:\s+([^→\s]+?)→([^\s-]+?))?\s+-\s+₹([\d.]+)(?:\s+\+\s+Driver\s+₹([\d.]+))?$/
    );
    if (!m) {
      notes.push(part);
      continue;
    }
    const [, rawMode, kmStr, fromStr, toStr, amtStr, driverStr] = m;
    const isKnown = KNOWN_MODES.includes(rawMode as TransportMode);
    legs.push({
      mode: isKnown ? (rawMode as TransportMode) : 'Custom',
      customMode: isKnown ? '' : rawMode,
      ownVehicle: Boolean(kmStr),
      from: fromStr && fromStr !== '?' ? fromStr : '',
      to: toStr && toStr !== '?' ? toStr : '',
      distanceKm: kmStr || '',
      roundTrip: false,
      amount: kmStr ? '' : amtStr || '',
      driverCharge: driverStr || '',
    });
  }

  return { legs, note: notes.join(' | ') };
}
