/**
 * Correos: an email-marketing kit for a Next.js + Supabase + Resend app.
 *
 * Rules of the folder (checked by `scripts/ci/check-correos-kit.mjs`, run before every build): it imports only installed
 * packages and its own files, names no brand, and reads no environment variable. The host app hands in a
 * `CorreosHost` (see `types.ts`).
 */
export type {
  AdminIdentity,
  Block,
  Brand,
  BrandColor,
  ButtonBlock,
  CorreosHost,
  EmailContent,
  ListLinks,
  PictureBlock,
  RenderedEmail,
  SingleMessage,
  SingleDestination,
  TestSendRecord,
  SingleSendResult,
  TextBlock,
  TextBody,
  BlockBackground,
  ColumnsBlock,
  ColumnSide,
  ColumnPicture,
  ColumnButton,
  DividerBlock,
  SpacerBlock,
  SpacerHeight,
  HeaderPictureBlock,
  HighlightBlock,
  RichAlign,
  RichBody,
  RichBreak,
  RichHeading,
  RichInline,
  RichList,
  RichNode,
  RichParagraph,
  RichSize,
  RichText,
  PublicPaths,
  SignupLimits,
  ConfirmationEmailWording,
  PublicWording,
  VisitorMessage,
  PublicCorreosHost,
} from './types';
export { parseBody, bodyToText, safeUrl } from './markup';
export type { BodyNode, Inline } from './markup';
export { validateBlocks, validateContent, validateRichBody, validateTextBody, openTextBody, MAX_BLOCKS } from './validate';
export type { RichCheckOptions } from './validate';
export {
  RICH_FORMAT,
  RICH_VERSION,
  RICH_SIZES,
  RICH_ALIGNS,
  RICH_HEADING_LEVELS,
  MAX_RICH_NODES,
  MAX_RICH_RUNS,
  MAX_RICH_CHARACTERS,
  MAX_RICH_LIST_ITEMS,
  MAX_RICH_LINK_LENGTH,
  isRichBody,
  cleanRichBody,
  cleanTextBody,
  stringToRich,
  richToText,
  textBodyToText,
} from './rich';
export { renderEmail, renderText, validateBrand, buttonColors, EmailDocument, EMAIL_WIDTH, CONTENT_WIDTH, MIN_PALETTE, MAX_PALETTE } from './template';
export {
  BLOCK_KINDS,
  BLOCK_KIND_NAMES,
  BLOCK_KEYS,
  COLUMN_SIDE_KEYS,
  COLUMN_PICTURE_KEYS,
  COLUMN_BUTTON_KEYS,
  COLUMN_SIDES,
  SPACER_HEIGHTS,
  SPACER_PIXELS,
  SPACER_HEIGHT_NAMES,
  BACKGROUND_KINDS,
  MIN_BUTTON_CONTRAST,
  isBlockKind,
  takesBackground,
  blockReadableColors,
} from './blocks';
export { contrastRatio, relativeLuminance, isReadable, isReadablePaletteText, paletteColor, readableOn, MIN_CONTRAST } from './contrast';
export type { ReadableColors } from './contrast';
export { sendTestEmail, TEST_SUBJECT_PREFIX } from './test-send';
export type { TestSendResult, TestSendRequest } from './test-send';
// Release 10: the one typed address of a test, and whether Correos holds it as blocked or unsubscribed.
export { readTestAddress, sameAddress, testAddressBlocked, MAX_TEST_ADDRESS_LENGTH } from './test-address';
export { sampleContent } from './sample';
// Release 8: the starting designs of a new email.
export { STARTING_DESIGNS, STARTING_DESIGN_KEYS, findStartingDesign } from './designs';
export type { StartingDesign, StartingDesignKey, StartingDesignOptions, DesignPictures } from './designs';
export { parseContactsCsv, looksLikeBinary, normalizeHeader, MAX_CSV_ROWS, MAX_CSV_BYTES, CSV_REFUSAL_MESSAGES } from './csv';
export type { CsvContactRow, CsvColumn, CsvParseResult, CsvRefusal } from './csv';
export { parseReason, LEGAL_BASES, LEGAL_BASIS_LABELS, REASON_MESSAGES } from './reason';
export type { LegalBasis, Reason, ReasonResult, ReasonOptions } from './reason';
export { isValidAddress, normalizeAddress, isUuid, readIds, searchTerm, containsAny, literalPattern, quotedValue, trimHidden, cleanCell, isHiddenChar, readPage } from './address';
export {
  GENERIC_FAILURE,
  DATABASE_CODE_MESSAGES,
  databaseCode,
  databaseErrorMessage,
  isUniqueViolation,
  LIST_MESSAGES,
  CONTACT_MESSAGES,
} from './messages';
export {
  PAGE_SIZE,
  addressFingerprint,
  listLists,
  parseListInput,
  createList,
  updateList,
  addContacts,
  searchContacts,
  getContactDetail,
  contactIdFor,
  eraseContact,
} from './contacts';
export type {
  AddCounts,
  AddContactsArgs,
  ContactDetail,
  ContactListItem,
  ContactMembership,
  ContactRowInput,
  ContactSource,
  EraseResult,
  ListInput,
  ListSummary,
  BlockReason,
} from './contacts';
export { STATE_LABELS, JOINED_VIA_LABELS, UNSUBSCRIBED_BY_LABELS, BLOCK_REASON_LABELS, labelFor, formatDate } from './labels';

// Release 2: the public side (signup, confirmation, one-click unsubscribe, preferences, who would be mailed).
export { SIGNUP_LIMITS, confirmationStillValid } from './limits';
// Release 8: the size of a drawn email (Gmail clips long ones).
export {
  GMAIL_CLIP_BYTES,
  GMAIL_CLIP_MESSAGES,
  SEND_ALLOWANCE_BYTES,
  SEND_ALLOWANCE_PER_LINK_BYTES,
  measureEmailHtml,
  trackedLinkCount,
  utf8Bytes,
} from './limits';
export type { EmailSize } from './limits';
export {
  PUBLIC_ANSWERS,
  ONE_CLICK_VALUE,
  confirmationUrl,
  preferencesUrl,
  oneClickUrl,
  listUnsubscribeHeaders,
  isOneClickBody,
  maskAddress,
  readToken,
  oneClickUnsubscribe,
  leaveEverything,
  PublicDatabaseError,
} from './public';
export type { PublicAnswer } from './public';
export { signup, readConfirmation, confirmSubscription, cleanVisitorName, consentGiven, confirmationContent, MAX_NAME_LENGTH } from './signup';
export type { SignupInput, SignupOutcome, SignupResult } from './signup';
export { readPreferences, savePreferences, leaveAllPreferences, readChoices, MAX_CHOICES } from './preferences';
export type { Choice, PreferenceList, PreferenceState, PreferencesView } from './preferences';
export { whoWouldBeMailed } from './audience';
export type { Recipient, AudienceResult } from './audience';

// Release 3: writing and sending campaigns, the engine, the webhook events of campaign mail.
export type {
  CampaignHost,
  CampaignMessage,
  CampaignTag,
  CampaignGroupResult,
  CampaignSender,
} from './types';
export {
  CAMPAIGN_TAG,
  CAMPAIGN_ID_TAG_NAME,
  SEND_ID_PARAM,
  PREVIEW_TOKEN,
  PREVIEW_SEND_ID,
  storedBlocks,
  campaignContent,
  campaignOneClickUrl,
  campaignLinks,
  campaignHeaders,
  campaignTags,
  campaignMessage,
  campaignPreview,
  readVersion,
  campaignVersionContent,
} from './campaign-message';
export type { GroupRow, StoredCampaignContent, StoredCampaignVersions, CampaignVersion } from './campaign-message';
export { runCampaignEngine, ENGINE_DEFAULTS, shortCode } from './engine';
export type { EngineOptions, EngineSummary, EngineEnd } from './engine';
export {
  CAMPAIGN_MESSAGES,
  EDITABLE_STATES,
  MAX_CAMPAIGN_LISTS,
  MAX_SUBJECT_LENGTH,
  MAX_PREVIEW_LINE_LENGTH,
  CAMPAIGNS_PAGE_SIZE,
  MAX_DAILY_LIMIT,
  listCampaigns,
  getCampaign,
  getCampaignContent,
  parseCampaignInput,
  createCampaign,
  saveCampaign,
  audienceCount,
  startCampaign,
  readTime,
  scheduleCampaign,
  cancelCampaign,
  stopCampaign,
  campaignReport,
  readDailyLimit,
  readDailyLimitInput,
  setDailyLimit,
  testSendCampaign,
  pickWinner,
  cleanBlocks,
  ABTEST_SHARE,
  ABTEST_WAIT_HOURS,
} from './campaigns';
export type { CampaignState, CampaignListItem, CampaignDetail, CampaignInput } from './campaigns';
export {
  CAMPAIGN_EVENT_TYPES,
  hasCampaignTag,
  campaignEventType,
  resendEmailId,
  bouncePermanent,
  eventDetail,
  campaignEventArgs,
  recordCampaignEvent,
  clickedLinkKind,
} from './webhook';
export type { CampaignEventType, CampaignEventVerdict, ResendWebhookEvent, CampaignLinkHost, CampaignLinkKind } from './webhook';

// Release 6: people sources (who may be brought in from a host's own tables), their one route and its wire shapes.
export {
  peopleRoute,
  readFilterValues,
  readRowsByIds,
  mapBounded,
  chunk,
  IN_CHUNK,
  PARALLEL_READS,
  READ_PAGE,
  COLLECT_STEP,
  PEOPLE_DEFAULTS,
  PEOPLE_MESSAGES,
} from './people-source';
export type { PeopleSource, PeopleFilterSpec, FilterValues, GroupCheck, PeopleRequest, PeopleResponse, PeopleContext } from './people-source';
export { PEOPLE_FILTER_PREFIX, PEOPLE_GIVEN_PARAM, PEOPLE_WRITTEN } from './people-wire';
export type {
  PeopleFilterOption,
  PeopleFilterWire,
  PeopleLimits,
  PeopleSetupAnswer,
  PeoplePageAnswer,
  PeopleCollectAnswer,
  PeopleGroupRequestBase,
  PeopleGroupRequest,
  PeopleGroupAnswer,
  PeopleErrorCode,
  PeopleErrorAnswer,
  PeopleWritten,
} from './people-wire';
