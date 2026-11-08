// Every user facing auth string, decided once (spec 0003).

export const MESSAGES = {
  wrongCredentials: "That username and password do not match.",
  throttled: "Too many tries. Please try again in about 15 minutes.",
  tooManySignups: "Too many sign ups from here. Please try again later.",
  usernameTaken: "That username is taken. Try another.",
  usernameInvalid: "Use 3 to 24 letters, numbers or underscores.",
  displayNameInvalid: "Enter a name between 1 and 40 characters.",
  passwordInvalid: "Use 8 to 128 characters.",
  wrongCurrentPassword: "That is not your current password.",
  emailInvalid: "Enter a valid email address.",
  emailTaken: "That address cannot be used. Try another.",
  emailSendFailed: "We could not send the email, try again.",
  noSendingDomain: "Email cannot be sent to this address yet. Ask a friend for a reset link instead.",
  forgotReply:
    "If that account has a verified email, a reset link is on its way. No email on your account? Ask a friend to make a reset link for you.",
  passwordChanged: "Password changed. Please sign in with your new password.",
  passwordUpdated: "Password updated.",
  signedOutOthers: "Every other device has been signed out.",
  verifyMailSent: "Check your inbox and open the link to confirm this address.",
  couldNotHelp: "You cannot make a reset link for this person.",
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
  sessionExpired: "You were signed out. Please sign in again.",
} as const;

export type LinkReason = "used" | "expired" | "invalid";

export const LINK_REASONS: Record<LinkReason, { title: string; body: string }> = {
  used: { title: "This link was already used", body: "Each link works once. Request a new one if you still need it." },
  expired: { title: "This link has expired", body: "Links only last a short time. Request a new one." },
  invalid: { title: "This link was used or is not valid", body: "It may already have been used, or copied wrongly. Request a new one." },
};
