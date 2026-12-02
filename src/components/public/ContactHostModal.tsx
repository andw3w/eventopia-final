import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { dataApi, errorMessage } from '@/api';
import { Button } from '@/components/ui/Button';
import { Field, Input, Textarea } from '@/components/ui/Field';
import { Modal } from '@/components/ui/Modal';
import { toast } from '@/store/toast';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function ContactHostModal({ open, onClose, eventId, eventTitle }: {
  open: boolean;
  onClose: () => void;
  eventId: string;
  eventTitle: string;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [tried, setTried] = useState(false);
  const [sending, setSending] = useState(false);
  const invalidName = tried && name.trim().length < 2;
  const invalidEmail = tried && !EMAIL.test(email.trim());
  const invalidMessage = tried && (message.trim().length < 5 || message.trim().length > 2000);
  const close = () => { if (!sending) onClose(); };

  useEffect(() => {
    if (!open) return;
    setName('');
    setEmail('');
    setMessage('');
    setTried(false);
  }, [open]);

  const submit = async () => {
    setTried(true);
    if (name.trim().length < 2 || !EMAIL.test(email.trim()) || message.trim().length < 5 || message.trim().length > 2000) return;
    setSending(true);
    try {
      await dataApi.action('contactHost', [eventId, name.trim(), email.trim(), message.trim()], null);
      toast.success('Message sent to the host', 'The event organizer has been notified.');
      onClose();
    } catch (error) {
      toast.error('Message not sent', errorMessage(error));
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal open={open} onClose={close} title="Contact the host"
      description={`Send a private message to the organizer of ${eventTitle}.`}
      footer={<>
        <Button variant="secondary" onClick={close} disabled={sending}>Cancel</Button>
        <Button onClick={submit} disabled={sending} icon={<Mail className="h-4 w-4" aria-hidden />}>
          {sending ? 'Sending…' : 'Send message'}
        </Button>
      </>}>
      <div className="space-y-4" data-testid="contact-host-form">
        <Field label="Your name" required error={invalidName ? 'Enter your name.' : undefined}>
          <Input autoComplete="name" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Your email" required hint="The host can reply to this address." error={invalidEmail ? 'Enter a valid email address.' : undefined}>
          <Input type="email" autoComplete="email" value={email} maxLength={254} onChange={(event) => setEmail(event.target.value)} />
        </Field>
        <Field label="Message" required hint={`${message.length}/2,000 characters`} error={invalidMessage ? 'Write between 5 and 2,000 characters.' : undefined}>
          <Textarea value={message} maxLength={2000} rows={6} onChange={(event) => setMessage(event.target.value)} placeholder="How can the host help?" />
        </Field>
      </div>
    </Modal>
  );
}
