import { Body, Container, Head, Heading, Html, Preview, Text } from "@react-email/components";

// Spec 0022 AC-4. The admin sign in code. Inline styles only, like the other mails.
export function AdminCodeEmail({ code }: { code: string }) {
  return (
    <Html lang="en">
      <Head />
      <Preview>Your admin sign in code</Preview>
      <Body style={{ backgroundColor: "#f0f0f0", fontFamily: "Helvetica, Arial, sans-serif", margin: 0, padding: "24px 0" }}>
        <Container style={{ backgroundColor: "#ffffff", borderRadius: 12, maxWidth: 480, padding: "32px 28px" }}>
          <Heading as="h1" style={{ color: "#1a1a1a", fontSize: 22, margin: "0 0 16px" }}>
            Your sign in code
          </Heading>
          <Text style={{ color: "#1a1a1a", fontSize: 32, fontWeight: 700, letterSpacing: 6, margin: "8px 0 16px" }}>{code}</Text>
          <Text style={{ color: "#1a1a1a", fontSize: 16, lineHeight: "24px" }}>The code is valid for 10 minutes and works once.</Text>
          <Text style={{ color: "#5f5f5f", fontSize: 14, lineHeight: "20px" }}>
            If this was not you, someone knows your password. Change it from the terminal with pnpm admin:password.
          </Text>
        </Container>
      </Body>
    </Html>
  );
}
