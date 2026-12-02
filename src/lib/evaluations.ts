import type { EvaluationForm } from '@/types';

export const DEFAULT_FEEDBACK_FORM_PREFIX = 'eventopia-feedback-';

export function defaultGuestFeedbackForm(eventId: string, eventTitle: string, createdAt = ''): EvaluationForm {
  return {
    id: `${DEFAULT_FEEDBACK_FORM_PREFIX}${eventId}`,
    eventId,
    title: `${eventTitle} — Guest feedback`,
    intro: 'Thanks for joining us. Share a quick rating and tell the organizer what you thought.',
    questions: [
      { id: 'overall-rating', type: 'rating', label: 'How was your overall experience?', required: true },
      { id: 'guest-comment', type: 'text', label: 'What did you enjoy, or what could we improve?', required: false },
    ],
    published: true,
    createdAt,
  };
}
