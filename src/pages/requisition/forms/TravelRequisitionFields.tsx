import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Calculator, MapPin } from 'lucide-react';

interface TravelRequisitionFieldsProps {
  formData: {
    travel_from: string;
    travel_to: string;
    purpose: string;
    start_date: string;
    end_date: string;
    duration: string;
    expense_transport: string;
    expense_local: string;
    expense_food: string;
    expense_driver: string;
    expense_accommodation: string;
    expense_misc: string;
  };
  onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
}

export function TravelRequisitionFields({ formData, onChange }: TravelRequisitionFieldsProps) {
  return (
    <>
      <Card className="shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 text-primary" />
            <CardTitle className="text-base">Trip & Schedule</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="travel_from">Travel From *</Label>
            <Input
              id="travel_from"
              name="travel_from"
              required
              value={formData.travel_from}
              onChange={onChange}
              placeholder="Origin City, State"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="travel_to">Travel To *</Label>
            <Input
              id="travel_to"
              name="travel_to"
              required
              value={formData.travel_to}
              onChange={onChange}
              placeholder="Destination City, State"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="purpose">Travel Purpose *</Label>
            <Input
              id="purpose"
              name="purpose"
              required
              value={formData.purpose}
              onChange={onChange}
              placeholder="e.g. Site Inspection and Client Meeting"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="start_date">Departure Date *</Label>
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
            <Label htmlFor="end_date">Expected Return Date *</Label>
            <Input
              type="date"
              id="end_date"
              name="end_date"
              required
              value={formData.end_date}
              onChange={onChange}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="duration">Duration (auto-calculated)</Label>
            <Input
              id="duration"
              name="duration"
              value={formData.duration}
              onChange={onChange}
              placeholder="e.g. 3 Days, 2 Nights"
            />
          </div>
        </CardContent>
      </Card>
    </>
  );
}
