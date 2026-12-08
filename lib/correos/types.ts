/**
 * Correos kit: the shapes shared by every part of the kit and by the host app.
 *
 * The kit is meant to be lifted out and installed in another Next.js + Supabase + Resend app. It imports
 * only installed packages and its own files, names no brand and reads no environment variable. Everything
 * app-specific (who is asking, how a message goes out, the brand itself) comes in through `CorreosHost`.
 */

/** One named colour of a brand's palette. */
export interface BrandColor {
  /** A stable key: lowercase letters, digits and hyphens (stored in emails, never shown). */
  key: string;
  /** The name an admin sees in the editor, in the brand's language. */
  label: string;
  /** The colour, as `#rrggbb`. */
  value: string;
}

/** One client's look and identity. One brand file per client, kept by the host app. */
export interface Brand {
  /** The brand's own name (shown nowhere by default; used for the logo's fallback text). */
  name: string;
  logo: {
    /** Absolute `https:` or `http:` address of the logo picture. The host turns its own path into this. */
    url: string;
    /** What the logo shows, for screen readers and when pictures are blocked. */
    description: string;
    /** Width drawn in the email, in pixels. */
    width: number;
    /** Height drawn in the email, in pixels. */
    height: number;
  };
  /** The one accent colour (buttons), as `#rrggbb`. */
  accentColor: string;
  /** The text colour that reads on the accent colour, as `#rrggbb`. */
  onAccentColor: string;
  /**
   * The frame's colours, each as `#rrggbb`. An email cannot read CSS variables, so the template draws these
   * literal values; they belong to the brand so the kit itself holds no colour of its own. `validateBrand`
   * refuses a brand whose frame pairs are not readable (4.5 to 1): text, heading and link on the sheet, the
   * text on the accent, the footer's text and links on the footer background.
   */
  /** The band behind the logo, full sheet width, at the top of the email. */
  headerBackgroundColor: string;
  /** Body text on the sheet. */
  textColor: string;
  /** Headings (a text block's title) on the sheet. */
  headingColor: string;
  /** Inline links on the sheet. */
  linkColor: string;
  /** Secondary text, kept for blocks that need a quieter line (the frame itself does not draw it). */
  mutedTextColor: string;
  /** The background around the sheet (the whole window of the email). */
  pageBackgroundColor: string;
  /** The background of the 600 px sheet that holds the email's blocks. */
  sheetBackgroundColor: string;
  /** The thin rule between the blocks and the footer. */
  ruleColor: string;
  /** The footer band's background. */
  footerBackgroundColor: string;
  /** The footer's text (the legal lines) on the footer background. */
  footerTextColor: string;
  /** The footer's links (unsubscribe, preferences) on the footer background. */
  footerLinkColor: string;
  /**
   * The named colours an admin may use for text and for block backgrounds: 2 to 8 entries, keys unique.
   * Every entry used as a background must carry at least one readable text colour and a readable link colour
   * of the palette, and every entry must be readable as text on at least one background (see `contrast.ts`).
   */
  palette: BrandColor[];
  /** One CSS font stack. No web font is loaded: the stack must end in fonts every reader has. */
  fontStack: string;
  /** The legal footer, one line each (legal name first). */
  footerLines: string[];
  /** Who campaigns are sent as (used by later releases; the test send uses the host's own sender). */
  sender: {
    name: string;
    address: string;
  };
  /** Optional address replies go to. */
  replyTo?: string;
  /** The language of the email, a BCP 47 tag such as `es`. Sets `lang` and the kit's few own words. */
  language: string;
}

// ---------------------------------------------------------------------------------------------------------
// Release 8: rich text. A small tree of plain values, never HTML. Checked value by value against an allow-list
// (`validateRichBody` in `validate.ts`), drawn by `template.tsx`, kept on save by `cleanRichBody` (`rich.ts`).
// ---------------------------------------------------------------------------------------------------------

/** Where a paragraph or a heading sits on its line. */
export type RichAlign = 'left' | 'center';

/** The text sizes an admin may choose (the template turns each into pixels). */
export type RichSize = 'small' | 'normal' | 'large';

/**
 * A run of text with its marks. `text` holds no line break (a line break is a `RichBreak`). `color` is the KEY
 * of one of the brand's palette colours, never a colour value. `link` is an absolute `https:`/`http:` address
 * with a host, or `mailto:`. `size` is not allowed inside a heading (the heading has its own size).
 */
export interface RichText {
  type: 'text';
  text: string;
  bold?: boolean;
  italic?: boolean;
  link?: string;
  color?: string;
  size?: RichSize;
}

/** A hard line break inside a paragraph, a heading or a bullet. */
export interface RichBreak {
  type: 'break';
}

/** Inline content: runs of text and line breaks. */
export type RichInline = RichText | RichBreak;

export interface RichParagraph {
  type: 'paragraph';
  align?: RichAlign;
  content: RichInline[];
}

/** A heading in two sizes: 2 is the larger, 3 the smaller (drawn as `h2` and `h3`). */
export interface RichHeading {
  type: 'heading';
  level: 2 | 3;
  align?: RichAlign;
  content: RichInline[];
}

/** A bullet list: each item is inline content (no list inside a list, no paragraph inside an item). */
export interface RichList {
  type: 'list';
  items: RichInline[][];
}

export type RichNode = RichParagraph | RichHeading | RichList;

/** A text block's rich body. `format` and `version` tell it apart from anything else. */
export interface RichBody {
  format: 'rich';
  version: 1;
  nodes: RichNode[];
}

/** A text block's body: the old symbol markup (a string, valid for ever) or a rich body. */
export type TextBody = string | RichBody;

/**
 * Release 8: a block's background colour. The KEY of one of the brand's palette colours (never a colour value);
 * `null` or absent means the sheet. Only text, button, two-column and highlighted-box blocks take one.
 */
export type BlockBackground = string | null;

/**
 * A text block. `body` is either the kit's small plain-text markup (see `markup.ts`; every email written before
 * release 8) or a rich body (release 8). Never HTML.
 */
export interface TextBlock {
  kind: 'text';
  title?: string;
  body: TextBody;
  background?: BlockBackground;
}

/** A picture block. */
export interface PictureBlock {
  kind: 'picture';
  /** Absolute `https:` or `http:` address. */
  url: string;
  /** What the picture shows, for screen readers and when pictures are blocked. */
  description: string;
  /** Optional address the picture links to (`https:`, `http:` or `mailto:`). */
  link?: string;
}

/** A button block. */
export interface ButtonBlock {
  kind: 'button';
  label: string;
  /** `https:`, `http:` or `mailto:`. */
  link: string;
  background?: BlockBackground;
}

// ---------------------------------------------------------------------------------------------------------
// Release 8: the new blocks. Small, flat shapes of plain values, checked key by key by `validate.ts`.
// ---------------------------------------------------------------------------------------------------------

/** A picture inside one side of a two-column block: the fields of a picture block, without its kind. */
export interface ColumnPicture {
  url: string;
  description: string;
  link?: string;
}

/** A button inside one side of a two-column block: the fields of a button block, without its kind. */
export interface ColumnButton {
  label: string;
  link: string;
}

/**
 * One side of a two-column block: a fixed stack of at most a picture, a text and a button, drawn in that order,
 * every part optional. Never a list of blocks, so a column can never hold another column.
 */
export interface ColumnSide {
  picture?: ColumnPicture;
  text?: TextBody;
  button?: ColumnButton;
}

/** Two columns side by side (stacked on a phone, left first). At least one side holds something. */
export interface ColumnsBlock {
  kind: 'columns';
  left: ColumnSide;
  right: ColumnSide;
  background?: BlockBackground;
}

/** A thin line across the sheet, in the brand's rule colour. */
export interface DividerBlock {
  kind: 'divider';
}

/** The three heights of a spacer (the template turns each into pixels). */
export type SpacerHeight = 'small' | 'medium' | 'large';

/** Empty room between blocks. */
export interface SpacerBlock {
  kind: 'spacer';
  height: SpacerHeight;
}

/** A picture the full width of the sheet (600 px, no side margin). */
export interface HeaderPictureBlock {
  kind: 'header-picture';
  /** Absolute `https:` or `http:` address. */
  url: string;
  /** What the picture shows, for screen readers and when pictures are blocked. */
  description: string;
}

/**
 * A highlighted box: a text that stands out (a tinted background and a rule on the left in the accent colour).
 * With a `background`, the box takes that palette colour.
 */
export interface HighlightBlock {
  kind: 'highlight';
  body: TextBody;
  background?: BlockBackground;
}

export type Block =
  | TextBlock
  | PictureBlock
  | ButtonBlock
  | ColumnsBlock
  | DividerBlock
  | SpacerBlock
  | HeaderPictureBlock
  | HighlightBlock;

/** One email's own content: what changes from email to email inside the brand's template. */
export interface EmailContent {
  subject: string;
  /** The preview line inbox lists show after the subject; hidden in the body. */
  previewLine: string;
  blocks: Block[];
}

/** Links that only later releases fill in. When absent, the template draws nothing in their place. */
export interface ListLinks {
  unsubscribeUrl?: string;
  preferencesUrl?: string;
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

/** Who a request comes from, as far as Correos is concerned. */
export type AdminIdentity =
  | { kind: 'admin'; adminId: string; email: string }
  | { kind: 'refused'; reason: 'not_signed_in' | 'not_admin' };

/**
 * Where a single message goes, and what kind of destination it is (release 10). Always exactly one address, as a
 * string: there is no list form.
 *   own_account  the signed-in admin's own account address, with the host's id for that person (the host checks
 *                its own per-user rule on it).
 *   typed_test   one address an admin typed for a test email. The host authorises it by a rule of its own for
 *                exactly this case (one test message, typed by an admin, never a list). A host without such a rule
 *                must refuse it, and must never treat it as the admin's own address.
 */
export type SingleDestination =
  | { kind: 'own_account'; address: string; userId: string }
  | { kind: 'typed_test'; address: string; adminId: string };

/** One finished message for exactly one recipient. */
export interface SingleMessage {
  /** The one recipient (see `SingleDestination`). */
  to: SingleDestination;
  subject: string;
  html: string;
  text: string;
}

/**
 * One entry of a host's own security record for a test email (release 10). Never an address, never content: who,
 * which campaign (null for the sample), which kind of destination, and how it ended.
 */
export interface TestSendRecord {
  adminId: string;
  campaignId: string | null;
  destination: 'own_account' | 'typed_address';
  outcome: 'sent' | 'refused' | 'not_configured' | 'failed';
}

export type SingleSendResult =
  | { status: 'sent' }
  | { status: 'refused'; reason: string }
  | { status: 'not_configured' };

/**
 * What the host app passes in, built once per request. Later releases add adapters here (lists, contacts,
 * the campaign sender, webhooks); each is a plain function so a test can hand in a fake.
 */
export interface CorreosHost extends CampaignHost {
  /** Who this request is from and whether they are an admin. */
  identify(): Promise<AdminIdentity>;
  /** Send one single message to one address. Never throws: every failure is a result. */
  sendSingle(message: SingleMessage): Promise<SingleSendResult>;
  /**
   * Release 10: true only when `sendSingle` holds an outbound rule of its own for a `typed_test` destination. Absent
   * or false: the kit sends no test to a typed address at all (only to the admin's own address), and refuses the
   * request; it never falls back to the admin's address.
   */
  typedTestAddresses?: boolean;
  /**
   * Release 10, optional: the host's own security record of a test email, called once per test that reached the
   * mail service step (after the outcome is known). It receives no address and no content. A host may leave it
   * out: the kit's own record (`email_test_sends`) is kept either way. A failure here never changes the result.
   */
  recordTestSend?(record: TestSendRecord): Promise<void>;
}

// ---------------------------------------------------------------------------------------------------------
// Release 3: sending campaigns
// ---------------------------------------------------------------------------------------------------------

/** One Resend tag. Name and value: ASCII letters, digits, `_` and `-` only; never an address. */
export interface CampaignTag {
  name: string;
  value: string;
}

/** One person's finished campaign message. The sender and the reply-to are the host's (the brand file's). */
export interface CampaignMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Both RFC 8058 headers, with the person's own one-click link. */
  headers: Record<string, string>;
  tags: CampaignTag[];
}

/**
 * The answer of the mail service for one group, sent with one idempotency key.
 *   accepted        the service took the group; `ids` are its message ids, one per message, in the order sent.
 *   refused         the service definitely refused the group (nothing went out); `code` is short and holds no address.
 *   conflict        HTTP 409 on the key: the service holds this key for another payload or is still busy with it.
 *   try_later       429, a transport error or a timeout: it is open whether anything went out. `retryAfterSeconds`
 *                   when the service said how long to wait (the engine does not wait for it: since release 5 a
 *                   group is never sent twice in one run; it comes back through the stale re-claim).
 *   not_configured  the host cannot send campaign mail at all (no key, no valid sender).
 */
export type CampaignGroupResult =
  | { status: 'accepted'; ids: string[] }
  | { status: 'refused'; code: string }
  | { status: 'conflict' }
  | { status: 'try_later'; retryAfterSeconds?: number }
  | { status: 'not_configured' };

/** The host's campaign sender: one call per group, under the group's key. Never throws. */
export interface CampaignSender {
  /** False when `sendGroup` would answer `not_configured`: the engine then claims nothing. */
  ready(): boolean;
  sendGroup(messages: CampaignMessage[], idempotencyKey: string): Promise<CampaignGroupResult>;
  /**
   * The longest one `sendGroup` call may take. The engine calls only when that, plus a margin for the note, still
   * fits in what is left of the run; without it the engine assumes its own default (15 s).
   */
  timeoutMs?: number;
}

/**
 * What the sending engine needs from the host. `CorreosHost` (the admin side) carries all of it; so does the
 * host the timer route builds, which has no signed-in person.
 */
export interface CampaignHost {
  brand: Brand;
  /** The site's base address, such as `https://example.test`, without a trailing slash. */
  baseUrl: string;
  /** Where the person's own one-click and preferences links point (release 2's endpoints). */
  paths: PublicPaths;
  campaignSender: CampaignSender;
  /**
   * The host's outbound rule for the addresses of one group: which of them may NOT be mailed (as given). A host
   * without such a rule answers none. A lookup that fails refuses every address it could not judge. If it
   * throws, the engine refuses the whole group.
   */
  refusedAddresses(addresses: string[]): Promise<string[]>;
  /** The time now (a test passes a fixed or stepping clock). */
  now(): Date;
}

// ---------------------------------------------------------------------------------------------------------
// Release 2: the public side (signup, confirmation, one-click unsubscribe, preferences). No sign-in.
// ---------------------------------------------------------------------------------------------------------

/** Paths on the host's own site, each starting with `/`. The kit joins them to `baseUrl`. */
export interface PublicPaths {
  /** The page a confirmation link opens. Its GET only shows; its button's POST confirms. */
  confirmPage: string;
  /** The preferences page, opened with the person's own token. */
  preferencesPage: string;
  /** The RFC 8058 one-click endpoint the `List-Unsubscribe` header points at. */
  oneClick: string;
}

/** The public form's limits: the one place their numbers live is `SIGNUP_LIMITS` in `limits.ts`. */
export interface SignupLimits {
  /** No new confirmation email to an address whose last one is younger than this many hours. */
  hoursBetweenConfirmations: number;
  /** Everybody together: from this many new public-form memberships in the last hour on, nothing is stored or sent. */
  signupsPerHour: number;
  /** The same, over the last 24 hours. */
  signupsPerDay: number;
  /** A confirmation link is valid this many days from its `confirmation_sent_at`. */
  confirmationValidDays: number;
}

/** The confirmation email's words. `body` and `closing` are the kit's plain-text markup (never HTML). */
export interface ConfirmationEmailWording {
  subject: string;
  previewLine: string;
  body: string;
  button: string;
  closing: string;
}

/** The words the kit needs from the host's one wording file, and the id of the consent text. */
export interface PublicWording {
  /** The id of the consent text the form shows. Stored with every consent the public side records. */
  versionId: string;
  confirmationEmail: ConfirmationEmailWording;
  consentMissing: string;
  invalidAddress: string;
  tooManyAttempts: string;
}

/** One message to a visitor (someone with no user account). */
export interface VisitorMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

/** What the host passes to the public side, built once per request. */
export interface PublicCorreosHost {
  brand: Brand;
  /** The site's base address, such as `https://example.test`, without a trailing slash. */
  baseUrl: string;
  paths: PublicPaths;
  wording: PublicWording;
  limits: SignupLimits;
  /** The name of the list the public form joins when the request names none. It must be public. */
  signupListName: string;
  /** Send one message to a visitor, from the brand's sender, under the host's outbound policy. Never throws. */
  sendToVisitor(message: VisitorMessage): Promise<SingleSendResult>;
  /** One server log line. The kit passes only fixed event names and statuses: never an address, a name or a token. */
  log(event: string): void;
  /** The time now (a test passes a fixed clock). */
  now(): Date;
}
