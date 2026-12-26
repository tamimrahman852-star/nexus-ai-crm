import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Privacy Policy" };

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      sections={[
        ["What we collect", "Your name, email address and password (handled by our authentication provider), and the business data you or your team add: leads, contacts, notes, tasks and emails. Public lead forms collect what the visitor types into them."],
        ["How we use it", "To run your workspace: sign you in, show your data, run the automations you set up and send the emails you ask for. We do not sell personal data."],
        ["Service providers", "Data is stored with Supabase and the site is served by our hosting provider. When enabled, Resend delivers email, SSLCommerz processes subscription payments (we never receive your card details), and Google Gemini or OpenAI receives your questions and the lead details needed to answer them."],
        ["Email tracking", "When tracking is turned on, emails sent from the CRM record opens and link clicks."],
        ["Cookies", "We use cookies to keep you signed in, remember your workspace and run the guest demo."],
        ["Your contacts", "You are responsible for having a lawful basis to store and contact the people in your workspace."],
        ["Access and deletion", "You can ask for a copy, correction or deletion of your personal data using the contact below."],
      ]}
    />
  );
}
