import { Body, Button, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

// One plain, short template for the verify and reset mails (spec 0003). Inline styles only,
// because mail apps ignore stylesheets.

export type LinkEmailProps = {
  preview: string;
  heading: string;
  intro: string;
  buttonLabel: string;
  url: string;
  footnote: string;
};

export function LinkEmail({ preview, heading, intro, buttonLabel, url, footnote }: LinkEmailProps) {
  return (
    <Html lang="en">
      <Head />
      <Preview>{preview}</Preview>
      <Body style={{ backgroundColor: "#faf6f0", fontFamily: "Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, maxWidth: 480, padding: "32px 28px" }}>
          <Heading as="h1" style={{ color: "#2b2118", fontSize: 22, margin: "0 0 16px" }}>
            {heading}
          </Heading>
          <Text style={{ color: "#4a3f35", fontSize: 16, lineHeight: "24px" }}>{intro}</Text>
          <Button
            href={url}
            style={{
              backgroundColor: "#b4532a",
              borderRadius: 8,
              color: "#ffffff",
              display: "inline-block",
              fontSize: 16,
              fontWeight: 600,
              padding: "12px 20px",
              textDecoration: "none",
            }}
          >
            {buttonLabel}
          </Button>
          <Text style={{ color: "#7a6c5f", fontSize: 14, lineHeight: "20px", marginTop: 24 }}>
            Or paste this address into your browser: {url}
          </Text>
          <Text style={{ color: "#7a6c5f", fontSize: 14, lineHeight: "20px" }}>{footnote}</Text>
        </Container>
      </Body>
    </Html>
  );
}
