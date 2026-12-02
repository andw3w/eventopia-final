import { Download } from 'lucide-react';
import type { Registration } from '@/types';
import { useData } from '@/store/data';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { PassCard } from '@/components/studio/PassCard';
import { downloadTicketPDF } from '@/lib/pdf';
import { ticketPayload } from '@/components/ui/QR';
import { fmtDate, timeRange } from '@/lib/utils';
import { toast } from '@/store/toast';

export function TicketModal({ reg, onClose }: { reg: Registration | null; onClose: () => void }) {
  const { events, users, venues } = useData();
  const event = reg && events.find((e) => e.id === reg.eventId);
  const user = reg && users.find((u) => u.id === reg.userId);
  const venue = event ? venues.find((v) => v.id === event.venueId) : undefined;
  return (
    <Modal open={!!reg} onClose={onClose} title="Your digital pass" description="QR pass — present it at the entrance." size="sm"
      footer={reg && event && user ? <>
        <Button variant="secondary" onClick={onClose}>Close</Button>
        <Button icon={<Download className="h-4 w-4" />} onClick={async () => { await downloadTicketPDF({ participant: user.name, studentId: user.studentId, eventTitle: event.title, date: fmtDate(event.date, 'EEE, MMM d, yyyy'), time: timeRange(event.startTime, event.endTime), venue: venue?.name ?? '', code: reg.ticketCode, payload: ticketPayload(reg.id, reg.ticketCode), status: reg.status }); toast.success('Ticket PDF downloaded'); }}>Download PDF</Button>
      </> : undefined}>
      {reg && event && user && <div className="py-2"><PassCard reg={reg} event={event} user={user} venue={venue} qrSize={120} /></div>}
    </Modal>
  );
}
