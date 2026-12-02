/**
 * Roles. Only `admin` and `organizer` are ACCOUNTS (they sign in). `participant` is the internal key for a
 * GUEST record: created when someone applies through the public site, never self-registered, with no
 * password and no sign-in. Guests reach their protected event info only through RSVP authorization.
 */
export type Role = 'admin' | 'organizer' | 'participant';
export type AdminLevel = 'owner' | 'moderator' | 'analyst';
export const ADMIN_LEVEL_LABEL: Record<AdminLevel, string> = { owner: 'Owner', moderator: 'Moderator', analyst: 'Analyst' };

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  /** Organisation / company. */
  department: string;
  /** Job title, e.g. "Principal Architect". */
  jobTitle?: string;
  /** Attendee interests used by the AI recommendations. */
  interests?: Interest[];
  /** Member / badge number. */
  studentId?: string;
  phone?: string;
  bio?: string;
  avatar?: string | null; // data URL
  status: 'active' | 'suspended';
  /** Admin access level (admins only, v6). Owners can change settings and other admins. */
  adminLevel?: AdminLevel;
  /** Organizer review state (v6): new organizer accounts can be reviewed by an admin. */
  review?: 'pending' | 'approved' | 'flagged';
  /** Reason recorded when an admin suspends the account. */
  suspendedReason?: string;
  joinedAt: string; // ISO
  lastActiveAt: string; // ISO
}

export const EVENT_CATEGORIES = [
  'Conferences & Conventions',
  'Trade Shows & Exhibitions',
  'Workshops & Training',
  'Product Launches',
  'Team-Building & Appreciation Events',
  'Board, Shareholder & Networking Events',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

/** Interest pills for AI recommendations. */
export const INTERESTS = ['Design', 'Sustainability', 'AI & Tech', 'Executive'] as const;
export type Interest = (typeof INTERESTS)[number];

export const TICKET_TIERS = ['general', 'vip', 'speaker'] as const;
export type TicketTier = (typeof TICKET_TIERS)[number];
export const TIER_LABEL: Record<TicketTier, string> = { general: 'General', vip: 'VIP Access Pass', speaker: 'Speaker' };
export const TIER_SHORT: Record<TicketTier, string> = { general: 'General', vip: 'VIP', speaker: 'Speaker' };

export type EventStatus = 'draft' | 'published' | 'cancelled';

export type EventAccess = 'application' | 'invite';

export interface CampusEvent {
  id: string;
  title: string;
  description: string;
  category: EventCategory;
  poster: string | null; // data URL or null → generated poster
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  venueId: string;
  organizerId: string;
  organizerName: string;
  organizerContact: string;
  maxParticipants: number;
  registrationDeadline: string; // YYYY-MM-DD
  requirements: string[];
  /** Public URL segment: /events/:slug. Stable once published (renaming an event keeps its URL). */
  slug: string;
  /** Hours an RSVP invitation stays valid. Default: 24 hours, capped at 24 h before doors (see invitationExpiry). */
  inviteExpiryHours?: number;
  /** Extra questions the organizer asks on the public application form. */
  questions?: string[];
  status: EventStatus;
  /** How guests get in: 'application' = public apply → organizer review → invitation;
   *  'invite' = private, shown publicly as "By invitation"; the organizer invites guests directly. Default 'application'. */
  access?: EventAccess;
  featured?: boolean;
  /** Total planned budget (= sum of budgetPlan). */
  budget: number;
  /** Planned budget per category. */
  budgetPlan?: Partial<Record<ExpenseCategory, number>>;
  /** Number of days (multi-day conferences, trade shows). */
  days?: number;
  /** Interest tags for recommendations. */
  tags?: Interest[];
  /** Ticket prices per tier (whole Philippine pesos, ₱). Speaker passes are complimentary. */
  prices?: Partial<Record<TicketTier, number>>;
  /** Seats reserved for the VIP Access Pass. */
  vipSeats?: number;
  /** Short editorial tagline. */
  tagline?: string;
  /**
   * Counts-only availability for the public catalogue (published events only, no guest rows).
   * `/public/data` fills it so anonymous pages can show honest seat numbers; the workspace omits
   * it and derives the same numbers from the registration rows instead.
   */
  availability?: EventAvailability;
  createdAt: string;
  updatedAt: string;
}

/** Aggregate seat counts attached to a published event by `/public/data`. Never personal data. */
export interface EventAvailability {
  /** Active applications holding a seat (pending + approved). */
  taken: number;
  /** Approved guests who accepted, or have not answered yet. */
  confirmed: number;
  /** Guests checked in at the door. */
  attended: number;
  /** Active VIP Access Pass requests. */
  vipTaken: number;
}

/** Application lifecycle. Every application is reviewed by the organizer (no auto-approval). `cancelled` = withdrawn. */
export type RegistrationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

/** An application to attend (historically "registration"). `userId` points at the guest record. */
export interface Registration {
  id: string;
  eventId: string;
  userId: string;
  status: RegistrationStatus;
  /** Public reference the applicant uses on /status, e.g. EVT-7K2Q9M. */
  reference: string;
  /** How it arrived: the public form, added by the organizer, or carried over from the old model. */
  source?: 'public' | 'manual' | 'migrated';
  /** Answers to the event's application questions. */
  answers?: Record<string, string>;
  /** Dietary / accessibility needs (shared only with the organizer). */
  needs?: string;
  /** When the applicant agreed to the privacy notice. */
  consentAt?: string;
  registeredAt: string;
  decidedAt?: string;
  ticketCode: string;
  tier?: TicketTier;
  /** Amount paid (₱, whole pesos). */
  amount?: number;
  manual?: boolean;
  checkedInAt?: string;
  checkInMethod?: 'camera' | 'list' | 'manual' | 'code';
  note?: string;
  /** RSVP state of an approved registration (v6). undefined on legacy rows = accepted.
   *  'invited' = invitation sent, awaiting the guest; 'accepted' = confirmed registration; 'declined'. */
  rsvp?: 'invited' | 'accepted' | 'declined';
  /** Seating: the table this guest is assigned to (v6). */
  tableId?: string;
  /** Food preferences the guest gave with their RSVP (shared with the organizer for catering). */
  dietary?: DietaryInfo;
}

/** Dietary preferences a guest can pick on the RSVP page. Labels live in `src/lib/dietary.ts`. */
export type DietPref = 'vegetarian' | 'vegan' | 'pescatarian' | 'halal' | 'kosher' | 'gluten_free' | 'dairy_free' | 'no_pork' | 'no_beef';
/** Common food allergens a guest can flag. */
export type Allergen = 'peanuts' | 'tree_nuts' | 'shellfish' | 'fish' | 'eggs' | 'milk' | 'soy' | 'wheat' | 'sesame';
export interface DietaryInfo {
  /** The guest said they have no restrictions (mutually exclusive with `prefs`). */
  none: boolean;
  prefs: DietPref[];
  allergies: Allergen[];
  /** Other allergies or intolerances, free text. */
  otherAllergies?: string;
  /** A note for the kitchen (e.g. "small portions", "no spicy food"). */
  notes?: string;
  updatedAt: string;
}

/** A table on an event's seating plan (v6). Positions are % of the plan canvas. */
/**
 * Anything placed on the seating floor. Tables and seating hold guests (`seats` ≥ 1); room features such as the
 * stage, bar or entrance are landmarks only (`seats` = 0). Limits per shape live in `src/lib/seating.ts`.
 */
export type SeatShape =
  | 'round' | 'square' | 'long' | 'oval' | 'head' | 'cocktail' // tables
  | 'chair' | 'row' | 'sofa' // seating without a table
  | 'stage' | 'podium' | 'dancefloor' | 'bar' | 'buffet' | 'entrance'; // room features

export interface SeatTable {
  id: string;
  eventId: string;
  name: string;
  seats: number;
  shape: SeatShape;
  /** Centre, in % of the floor's width / height. */
  x: number;
  y: number;
  /** Clockwise rotation in degrees (0–345). */
  rotation?: number;
}

export interface Venue {
  id: string;
  name: string;
  building: string;
  location: string;
  /** Kind of room, e.g. Function Hall, Ballroom, Conference Room (free text; see VENUE_TYPES). */
  type: string;
  capacity: number;
  facilities: string[];
  description: string;
  hourlyRate: number;
  status: 'available' | 'maintenance';
  hue: number; // decorative hue for generated imagery
  partner?: boolean; // off-site partner venue
  seating?: 'Theatre' | 'Banquet' | 'Cabaret' | 'Gallery standing';
  /** Floor level label. */
  level?: string;
}

/** A slot on the multi-track agenda. */
export interface Session {
  id: string;
  eventId: string;
  title: string;
  track: string;
  venueId: string;
  date: string;
  startTime: string;
  endTime: string;
  speaker: string;
  speakerRole?: string;
  description: string;
  capacity: number;
  /** Live headcount in the room. */
  attended: number;
  kind?: 'keynote' | 'talk' | 'panel' | 'workshop' | 'break' | 'performance' | 'dining';
}

export type ReservationStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface Reservation {
  id: string;
  venueId: string;
  eventId?: string;
  requestedBy: string; // user id
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  attendees: number;
  notes?: string;
  status: ReservationStatus;
  createdAt: string;
}

export const EXPENSE_CATEGORIES = ['Venue', 'Catering', 'Production/AV', 'Speakers', 'Marketing'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export interface Expense {
  id: string;
  eventId: string;
  category: ExpenseCategory;
  description: string;
  estimated: number;
  amount: number; // actual
  date: string;
  vendor?: string;
  receipt?: string | null;
  createdAt: string;
}

export interface TeamMember {
  id: string;
  name: string;
  role: string;
  email: string;
}

export type TaskStatus = 'todo' | 'in_progress' | 'completed';
export type Priority = 'low' | 'medium' | 'high';

export interface Task {
  id: string;
  eventId: string;
  title: string;
  description?: string;
  assigneeId: string;
  priority: Priority;
  deadline: string;
  status: TaskStatus;
  createdAt: string;
}

export type QuestionType = 'rating' | 'choice' | 'text';
export interface EvalQuestion {
  id: string;
  type: QuestionType;
  label: string;
  options?: string[];
  required: boolean;
}
export interface EvaluationForm {
  id: string;
  eventId: string;
  title: string;
  intro: string;
  questions: EvalQuestion[];
  published: boolean;
  createdAt: string;
}
export interface EvaluationResponse {
  id: string;
  formId: string;
  eventId: string;
  userId: string;
  answers: Record<string, string | number>;
  submittedAt: string;
}

export interface CertificateTemplate {
  eventId: string;
  title: string;
  subtitle: string;
  body: string;
  signatory1: string;
  signatory1Title: string;
  signatory2: string;
  signatory2Title: string;
  style: 'classic' | 'modern' | 'minimal';
  requireEvaluation: boolean;
  releasedRegistrationIds?: string[];
}

export type NotificationType =
  | 'registration'
  | 'approval'
  | 'rejection'
  | 'reminder'
  | 'schedule'
  | 'venue'
  | 'announcement'
  | 'ticket'
  | 'attendance'
  | 'evaluation'
  | 'certificate'
  | 'capacity'
  | 'budget'
  | 'message'
  | 'system';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  createdAt: string;
  read: boolean;
  link?: string;
}

export interface ContactMessage {
  id: string;
  eventId: string;
  organizerId: string;
  senderName: string;
  senderEmail: string;
  message: string;
  createdAt: string;
  readAt?: string;
}

export interface Activity {
  id: string;
  actorId: string;
  type: 'event' | 'registration' | 'attendance' | 'user' | 'venue' | 'budget' | 'task' | 'evaluation' | 'certificate' | 'system';
  message: string;
  createdAt: string;
}

/* ==========================================================
   RSVP invitations (Elevation II). Only the SHA-256 hash of the link token is stored; the token itself
   exists once, in the outbox message. Resending rotates the token (old links stop working).
   ========================================================== */
export interface Invitation {
  id: string;
  registrationId: string;
  eventId: string;
  guestId: string;
  /** SHA-256 of the 256-bit link token, or null when no live link exists (e.g. migrated rows). */
  tokenHash: string | null;
  issuedAt: string;
  expiresAt: string;
  openedAt?: string;
  response?: 'accepted' | 'declined';
  respondedAt?: string;
  revokedAt?: string;
  sendCount: number;
  /** Carried over from the pre-invitation model (approved registration → accepted invitation). */
  migrated?: boolean;
  /** Invited directly by the organizer (no application). */
  direct?: boolean;
}

export type OutboxKind = 'application_received' | 'decision_approved' | 'decision_rejected' | 'invitation' | 'reminder' | 'link_resent' | 'rsvp_confirmed' | 'announcement' | 'certificate' | 'evaluation_response';

/** Email record. The server delivers it; organizers can read the outbox to see what guests receive. */
export interface OutboxMessage {
  id: string;
  kind: OutboxKind;
  to: string;
  toName: string;
  guestId?: string;
  eventId?: string;
  registrationId?: string;
  subject: string;
  body: string;
  /** Link included in the message (may contain a one-time token for invitations). */
  link?: string;
  createdAt: string;
  deliveryStatus?: 'queued' | 'sent' | 'failed';
  deliveryError?: 'smtp_not_configured' | 'smtp_failed';
  deliveredAt?: string;
}


/* ------------------------------------------------------------------ platform administration (v6) */

/** A report against a public event (policy concern), raised from the event page or by staff. */
export interface ContentReport {
  id: string;
  eventId: string;
  reason: 'misleading' | 'inappropriate' | 'spam' | 'safety' | 'other';
  details: string;
  reporterEmail?: string;
  createdAt: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolution?: string;
  handledBy?: string;
  handledAt?: string;
}

export interface Announcement {
  id: string;
  title: string;
  body: string;
  audience: 'all' | 'organizers' | 'admins';
  status: 'draft' | 'scheduled' | 'sent';
  scheduledFor?: string;
  sentAt?: string;
  createdBy: string;
  createdAt: string;
}

export interface MessageTemplate {
  id: string;
  kind: OutboxKind;
  name: string;
  subject: string;
  body: string;
  updatedAt: string;
}

export interface SupportTicket {
  id: string;
  name: string;
  email: string;
  role: 'organizer' | 'guest';
  subject: string;
  body: string;
  status: 'open' | 'pending' | 'closed';
  priority: 'low' | 'normal' | 'high';
  createdAt: string;
  replies: { by: string; body: string; at: string }[];
}

/** Platform-wide settings + landing content. Stored as a single-row collection. */
export interface PlatformSettings {
  id: 'platform';
  heroEyebrow: string;
  heroSubtitle: string;
  featuredEventIds: string[];
  disabledCategories: EventCategory[];
  policies: { requireOrganizerReview: boolean; maxCapacity: number; allowInviteOnly: boolean; reportAutoHide: number; guestDataRetentionDays: number };
  integrations: { id: string; name: string; description: string; enabled: boolean }[];
  /** Company logo on the guest RSVP and event pages (set by an admin). Absent = Eventopia branding. */
  rsvpBranding?: RsvpBranding;
  updatedAt: string;
}

/** How the company logo appears on guest pages (/rsvp/:token, /guest/:token). See `src/lib/branding.ts`. */
export interface RsvpBranding {
  /** Logo as a data URL (PNG, JPEG, WebP or SVG), or null for none. */
  logo: string | null;
  /** Optional version for the dark theme (e.g. a white logo). Falls back to `logo`. */
  logoDark: string | null;
  /** Company name — the logo's alt text and the "Hosted by" line. */
  companyName: string;
  size: 'sm' | 'md' | 'lg';
  /** Where the logo shows: the top bar, the top of the invitation card, or both. */
  placement: 'header' | 'invitation' | 'both';
  /** A light rounded backing behind the logo, so dark logos stay readable in the dark theme. */
  plate: boolean;
  /** Keep a small "via Eventopia" mark in the top bar. */
  cobrand: boolean;
}

/**
 * Every collection the app works with. The store starts with all of them empty; the backend fills them
 * (`/public/data` for visitors, `/workspace` for signed-in staff). See docs/BACKEND.md.
 */
export interface DataSnapshot {
  users: User[]; venues: Venue[]; events: CampusEvent[]; sessions: Session[]; registrations: Registration[];
  reservations: Reservation[]; expenses: Expense[]; team: TeamMember[]; tasks: Task[];
  evaluationForms: EvaluationForm[]; evaluationResponses: EvaluationResponse[]; certificateTemplates: CertificateTemplate[];
  notifications: AppNotification[]; inboxMessages: ContactMessage[]; activities: Activity[];
  /** RSVP invitations. */
  invitations: Invitation[];
  /** Outgoing email the server has sent (or will send) to guests. */
  outbox: OutboxMessage[];
  tables: SeatTable[];
  reports: ContentReport[];
  announcements: Announcement[];
  templates: MessageTemplate[];
  tickets: SupportTicket[];
  platform: PlatformSettings[];
}
export const DATA_KEYS: (keyof DataSnapshot)[] = [
  'users', 'venues', 'events', 'sessions', 'registrations', 'reservations', 'expenses', 'team', 'tasks', 'evaluationForms',
  'evaluationResponses', 'certificateTemplates', 'notifications', 'inboxMessages', 'activities', 'invitations', 'outbox', 'tables', 'reports',
  'announcements', 'templates', 'tickets', 'platform',
];
export const emptySnapshot = (): DataSnapshot => Object.fromEntries(DATA_KEYS.map((k) => [k, []])) as unknown as DataSnapshot;
