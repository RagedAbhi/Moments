// Every user facing auth string, decided once (spec 0003).

export const MESSAGES = {
  wrongCredentials: "That username and password do not match.",
  throttled: "Too many tries. Please try again in about 15 minutes.",
  tooManySignups: "Too many sign ups from here. Please try again later.",
  usernameTaken: "That username is taken. Try another.",
  usernameUnavailable:
    "We could not make a username from that name. Try a slightly different full name.",
  fullNameInvalid: "Enter your full name (1 to 60 characters).",
  usernameInvalid: "Use 3 to 24 letters, numbers or underscores.",
  slowDown: "Slow down a little and try again soon.",
  displayNameInvalid: "Enter a name between 1 and 40 characters.",
  passwordInvalid: "Use 8 to 128 characters.",
  wrongCurrentPassword: "That is not your current password.",
  // Delete my account and Restore my account (spec 0021)
  // Admin sign in (spec 0022)
  adminWrongCode: "That code is not right. Check the email and try again.",
  adminCodeGone: "That code no longer works. Sign in again to get a new one.",
  auditFailed: "Something went wrong, nothing was changed. Please try again.",
  adminMailFailed: "We could not send the code. Please try again.",
  // Admin console (spec 0024)
  adminAlreadyDeleted: "Already deleted. Nothing was changed.",
  adminAlreadyRestored: "Already restored. Nothing was changed.",
  adminNeedReason: "Choose why, and write a note of 1 to 500 characters.",
  adminNeedNote: "Write a note of 1 to 500 characters.",
  adminGone: "That item is not there any more.",
  adminDeleted:
    "Deleted. It is held for the retention period and can be restored.",
  adminRestored: "Restored.",
  // Legal holds and authority requests (spec 0025)
  holdBadInput: "Check the fields. Each one needs text within its limit.",
  holdNeedReason: "Write a reason of 1 to 500 characters.",
  holdBadDay: "Use a day that is today or earlier, like 2026-11-26.",
  holdAlreadyDone: "That was already done. Nothing was changed.",
  holdBeingErased: "This is being erased. Nothing was changed.",
  holdHoldsActive: "Release every active hold before closing this request.",
  holdLimit: "That limit is reached. Nothing was changed.",
  holdRequestClosed: "This request is closed. It takes notes only.",
  holdNotFound: "That is not there, or it cannot be held.",
  holdNotRestorable: "Under legal hold. Release it first.",
  holdBadDate: "Pick a day later than the current date and within 5 years.",
  holdTooLarge: "That file is over 3 MB. Export the items one by one.",
  holdPlaced: "Hold placed.",
  holdReleased: "Hold released.",
  holdNoted: "Note added.",
  holdClosed: "Request closed.",
  holdExtended: "Purge date moved.",
  restoreGone:
    "This account cannot be restored here. Sign in again, or ask the person who runs Moments.",
  emailInvalid: "Enter a valid email address.",
  emailTaken: "That address cannot be used. Try another.",
  emailSendFailed: "We could not send the email, try again.",
  noSendingDomain:
    "Email cannot be sent to this address yet. Moments does not have a sending domain set up.",
  forgotReply:
    "If that account has a confirmed email, a reset link is on its way.",
  // Email required at sign up (spec 0017)
  checkYourEmail:
    "Check your email and open the link to finish creating your account.",
  confirmEmailFirst:
    "Confirm your email first. We sent a link when you signed up.",
  emailConfirmed: "Email confirmed. Sign in now.",
  verifyResendReply:
    "If that account is waiting for confirmation, a new link is on its way.",
  alreadyConfirmed: "That account is already confirmed. Sign in instead.",
  emailTakenAtConfirm:
    "That address is already used on another account. Sign in, then choose Use a different address.",
  passwordChanged: "Password changed. Please sign in with your new password.",
  passwordUpdated: "Password updated.",
  signedOutOthers: "Every other device has been signed out.",
  verifyMailSent: "Check your inbox and open the link to confirm this address.",
  generic: "Something went wrong. Please try again.",
  inviteUsed: "This invite was already used.",
  inviteCancelled: "This invite was cancelled.",
  inviteExpired: "This invite has expired.",
  inviteInvalid: "This invite link is not valid.",
  // Circle (spec 0005)
  lookupNotFound: "No one has that username.",
  lookupThrottled: "Too many lookups. Please try again later.",
  requestThrottled: "You have sent a lot of requests. Please try again later.",
  requestSent: "Request sent.",
  nowFriends: "You are now friends.",
  requestAccepted: "Request accepted.",
  requestDeclined: "Request declined.",
  requestCancelled: "Request cancelled.",
  alreadyFriends: "Already in your Circle.",
  unfriended: "Removed from your Circle.",
  stale: "That has already changed. Refreshing.",
  inviteLimit: "You already have 5 open invite links. Cancel one first.",
  inviteCreated: "Invite link made. Copy it now, it is shown only once.",
  inviteCancelledByYou: "Invite cancelled.",
  // Invites sent by email (spec 0020)
  inviteEmailInvalid: "Enter a valid email address.",
  inviteEmailExists: "They already have a Moments account.",
  inviteEmailAlreadySent: "You already sent an invite to that address today.",
  inviteEmailLimit:
    "You already have 20 open invites by email. Cancel one first.",
  inviteEmailThrottled:
    "You have reached today's limit of invite emails. Please try again tomorrow.",
  inviteEmailFailed: "We could not send the invite. Please try again.",
  inviteEmailMomentFull:
    "This Moment already has as many people as it can hold.",
  // New Moment (spec 0006)
  badReservation: "Start a new Moment. This one can't be saved.",
  momentInvalid: "Check the highlighted fields and try again.",
  cannotTag:
    "One of the people you tagged can't be added any more. Remove them and share again.",
  momentShared: "Moment shared",
  momentUpdated: "Moment updated",
  momentDeleted: "Moment deleted",
  // Hearth cards (spec 0013)
  linkCopied: "Link copied",
  linkCopyFailed: "Could not copy the link",
  tooManyCompanions: "A Moment can have up to 30 people.",
  pickerFull: "A Moment can have up to 30 people, including you.",
  pendingNote:
    "Pending people join when they accept. The request stays even if you cancel this Moment.",
  sessionExpired: "You were signed out. Please sign in again.",
  // Echoes (spec 0009)
  echoNeedsWords: "Write something to share your Echo.",
  echoTooLong: "Use 2000 characters or fewer.",
  echoCannotAdd:
    "You can read this Moment, but you can no longer add Echoes to it.",
  echoFull: "This Moment has 100 Echoes, the most it can hold.",
  echoThrottled:
    "You have added a lot of Echoes. Please try again in about 15 minutes.",
  echoCannotMention:
    "One of the people you mentioned can't be mentioned any more. Remove them and share again.",
  echoTooManyMentions: "An Echo can mention up to 10 people.",
  echoAlreadyAdded:
    "That Echo was already added. Reload the page to write another.",
  echoAdded: "Echo added",
  echoDeleted: "Echo deleted",
  echoDeleteFailed: "We could not delete that Echo. Please try again.",
  echoShareFailed: "Could not share. Check your connection and try again.",
  // Social feed (spec 0010)
  likeFailed: "We could not save your like. Please try again.",
  likeThrottled:
    "You have liked a lot of Moments. Please try again in about 15 minutes.",
  likeSignedOut: "Your session ended. Sign in again, then tap the heart again.",
  momentEmpty: "Add a photo, a title or a caption to share.",
  momentGone: "This Moment is no longer available.",
  composerNotReady: "Getting ready...",
  prepareFailed: "We could not get the Echo box ready. Please try again.",
  feedLoading: "Loading more Moments",
  feedEnd: "You are all caught up",
  likersTitle: "Liked by",
  noOneToMention: "There is no one to mention yet.",
  // Notifications (spec 0011)
  notificationsFailed:
    "We could not load your notifications. Please try again.",
  allMarkedRead: "All notifications marked read",
  markAllFailed: "We could not mark them read. Please try again.",
  notificationsEmptyTitle: "Nothing yet",
  notificationsEmpty:
    "When a friend tags you, mentions you or likes your Moment, you will see it here.",
} as const;

/** Spec 0010 AC-5: a Companion who is no longer a friend of the author tried to like. */
export const likeNotAllowed = (name: string) =>
  `You can only like Moments while you are friends with ${name}.`;

/** Spec 0010 AC-12: shown in place of the Echo field for a former friend. */
export const formerFriendLine = (name: string) =>
  `You can read this Moment, but you can only add Echoes and likes while you are friends with ${name}.`;

/** Spec 0009 AC-7: the line on a chip that can no longer be mentioned. */
export const cannotMention = (name: string) =>
  `You can no longer mention ${name}.`;

/** Spec 0006: "Photo N didn't finish uploading. Retry or remove it." */
export const photoMissing = (n: number) =>
  `Photo ${n} didn't finish uploading. Retry or remove it.`;

export type LinkReason = "used" | "expired" | "invalid";

export const LINK_REASONS: Record<LinkReason, { title: string; body: string }> =
  {
    used: {
      title: "This link was already used",
      body: "Each link works once. Request a new one if you still need it.",
    },
    expired: {
      title: "This link has expired",
      body: "Links only last a short time. Request a new one.",
    },
    invalid: {
      title: "This link was used or is not valid",
      body: "It may already have been used, or copied wrongly. Request a new one.",
    },
  };
