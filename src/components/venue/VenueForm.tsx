import { useState } from 'react';
import type { Venue } from '@/types';
import { useData } from '@/store/data';
import { useCurrentUser } from '@/store/session';
import { Button } from '@/components/ui/Button';
import { Field, Input, NumberInput, Select, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/store/toast';

/** Venue kinds offered when adding a room. */
export const VENUE_TYPES = ['Function Hall', 'Ballroom', 'Conference Room', 'Auditorium', 'Lecture Hall', 'Restaurant', 'Garden / Open Air', 'Rooftop', 'Gallery', 'Chapel', 'Indoor Arena', 'Other'];

/**
 * Add / edit a venue (room). Shared by the Venues page and the event wizard ("Add a room"), so an organizer
 * can create the room they're using without leaving the event they're composing. `onSaved` gets the room's id.
 */
export function VenueForm({ open, venue, onClose, onSaved, prefill }: { open: boolean; venue: Venue | null; onClose: () => void; onSaved?: (id: string) => void; prefill?: { capacity?: number } }) {
  const me = useCurrentUser()!;
  const saveVenue = useData((s) => s.saveVenue);
  const blank = { name: '', building: '', location: '', type: 'Function Hall' as Venue['type'], capacity: 50, facilities: '', description: '', hourlyRate: 0, status: 'available' as Venue['status'] };
  const [f, setF] = useState(blank);
  const [err, setErr] = useState<Record<string, string>>({});
  const [lastId, setLastId] = useState<string | null | undefined>(undefined);
  if (open && lastId !== (venue?.id ?? null)) {
    setLastId(venue?.id ?? null);
    setF(venue ? { ...venue, facilities: venue.facilities.join(', ') } : { ...blank, capacity: prefill?.capacity || blank.capacity });
    setErr({});
  }
  const submit = () => {
    const e: Record<string, string> = {};
    if (f.name.trim().length < 3) e.name = 'Enter a venue name.';
    if (!f.building.trim()) e.building = 'Required.';
    if (!(Number(f.capacity) > 0)) e.capacity = 'Capacity must be greater than 0.';
    if (Number(f.hourlyRate) < 0) e.hourlyRate = 'Cannot be negative.';
    setErr(e);
    if (Object.keys(e).length) return;
    const id = saveVenue({ ...(venue ?? { hue: Math.floor(Math.random() * 360) }), ...f, id: venue?.id, capacity: Number(f.capacity), hourlyRate: Number(f.hourlyRate), facilities: f.facilities.split(',').map((x) => x.trim()).filter(Boolean) } as Venue, me.id);
    toast.success(venue ? 'Venue updated' : 'Venue added', f.name);
    setLastId(undefined); onClose(); onSaved?.(id);
  };
  return (
    <Modal open={open} onClose={() => { setLastId(undefined); onClose(); }} title={venue ? 'Edit venue' : 'Add venue'} size="lg"
      footer={<><Button variant="secondary" onClick={() => { setLastId(undefined); onClose(); }}>Cancel</Button><Button onClick={submit}>{venue ? 'Save' : 'Add venue'}</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Venue name" htmlFor="vf-name" error={err.name} required className="sm:col-span-2"><Input placeholder="e.g. Courtyard Atrium" id="vf-name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} invalid={!!err.name} /></Field>
        <Field label="Building" htmlFor="vf-b" error={err.building} required><Input placeholder="e.g. Main building" id="vf-b" value={f.building} onChange={(e) => setF({ ...f, building: e.target.value })} invalid={!!err.building} /></Field>
        <Field label="Location" htmlFor="vf-l"><Input placeholder="e.g. Ground floor, east wing" id="vf-l" value={f.location} onChange={(e) => setF({ ...f, location: e.target.value })} /></Field>
        <Field label="Type" htmlFor="vf-t"><Select id="vf-t" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as Venue['type'] })}>{[...new Set([...VENUE_TYPES, f.type])].map((t) => <option key={t}>{t}</option>)}</Select></Field>
        {me.role === 'admin' && <Field label="Status" htmlFor="vf-s"><Select id="vf-s" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Venue['status'] })}><option value="available">Available</option><option value="maintenance">Maintenance</option></Select></Field>}
        <Field label="Capacity" htmlFor="vf-c" error={err.capacity} required><NumberInput placeholder="e.g. 200" id="vf-c" max={100000} value={f.capacity} onValue={(n) => setF({ ...f, capacity: n })} invalid={!!err.capacity} /></Field>
        <Field label="Hourly rate (₱)" htmlFor="vf-r" error={err.hourlyRate}><NumberInput placeholder="0" free id="vf-r" value={f.hourlyRate} onValue={(n) => setF({ ...f, hourlyRate: n })} /></Field>
        <Field label="Facilities & equipment" htmlFor="vf-f" hint="Separate with commas" className="sm:col-span-2"><Input id="vf-f" value={f.facilities} onChange={(e) => setF({ ...f, facilities: e.target.value })} placeholder="Projector, Sound system, Air-conditioning" /></Field>
        <Field label="Description" htmlFor="vf-d" className="sm:col-span-2"><Textarea placeholder="Layout, equipment and access notes" id="vf-d" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} rows={3} /></Field>
      </div>
    </Modal>
  );
}
