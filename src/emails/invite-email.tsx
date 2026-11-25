import { Body, Button, Container, Head, Html, Img, Preview, Text } from "@react-email/components";

// The email an invite is sent in (spec 0020). One component, two versions: with `momentDate` it is the version
// built around a Moment (a Moment was shared with you on that day), without it the plain "wants to share a moment
// with you" version. Inline styles only, because mail apps ignore stylesheets.

export type InviteEmailProps = {
  /** The inviter's display name, as typed. React escapes it. */
  inviterName: string;
  /** The first word of the display name. */
  inviterFirstName: string;
  /** The Moment's date, written the way the app writes it. Set only for the version built around a Moment. */
  momentDate?: string;
  /** True when a blurred picture is attached under this content id. */
  withPhoto?: boolean;
  url: string;
  /** How many days the link works. */
  days: number;
};

/** The content id the blurred picture is attached under, and the `src` that points at it. */
export const INVITE_PHOTO_CID = "invite-photo";

export function InviteEmail({ inviterName, inviterFirstName, momentDate, withPhoto, url, days }: InviteEmailProps) {
  const aboutMoment = Boolean(momentDate);
  const lead = aboutMoment
    ? `${inviterName} shared a moment with you on ${momentDate}.`
    : `${inviterName} would love to share a moment with you.`;
  const preview = aboutMoment ? `${inviterFirstName} shared a moment with you` : `${inviterFirstName} wants to share a moment with you`;
  const button = aboutMoment ? "See the moment" : `Join ${inviterFirstName} on Moments`;
  const place = aboutMoment
    ? "It is kept in Moments, a private place for family and close friends. There are no strangers, no ads and nothing public. Join to see it and add your side of the story."
    : `They keep the moments that matter in Moments, a private place for family and close friends. There are no strangers, no ads and nothing public. ${inviterFirstName} has saved a place for you.`;

  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#f0f0f0", fontFamily: "Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, maxWidth: 480, padding: "32px 28px" }}>
          {/* Not a Heading: React Email writes headings in capitals in the plain text copy. */}
          <Text style={{ color: "#1a1a1a", fontSize: 22, fontWeight: 700, lineHeight: "30px", margin: "0 0 16px" }}>{lead}</Text>
          {aboutMoment && withPhoto ? (
            <Img
              src={`cid:${INVITE_PHOTO_CID}`}
              alt="A blurred picture from the moment"
              width={424}
              style={{ borderRadius: 8, display: "block", margin: "0 0 16px", maxWidth: "100%" }}
            />
          ) : null}
          <Text style={{ color: "#1a1a1a", fontSize: 16, lineHeight: "24px" }}>{place}</Text>
          <Button
            href={url}
            style={{
              backgroundColor: "#b83c09",
              borderRadius: 8,
              color: "#ffffff",
              display: "inline-block",
              fontSize: 16,
              fontWeight: 600,
              padding: "12px 20px",
              textDecoration: "none",
            }}
          >
            {button}
          </Button>
          <Text style={{ color: "#1a1a1a", fontSize: 16, lineHeight: "24px", marginTop: 24 }}>
            It takes about a minute. Choose a username and a password and you are in.
            {aboutMoment ? " The moment will be waiting for you, and " : " "}
            You will be connected with {inviterFirstName} from the start.
          </Text>
          <Text style={{ color: "#1a1a1a", fontSize: 16, lineHeight: "24px" }}>See you there, The Moments team</Text>
          <Text style={{ color: "#5f5f5f", fontSize: 14, lineHeight: "20px", marginTop: 24 }}>
            Or paste this address into your browser: {url}
          </Text>
          <Text style={{ color: "#5f5f5f", fontSize: 14, lineHeight: "20px" }}>
            You got this email because {inviterName} entered your address. If you would rather not join, you can ignore it and
            nothing will happen. The link works once and expires in {days} days.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
