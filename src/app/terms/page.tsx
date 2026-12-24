import type { Metadata } from "next";
import { LegalPage } from "@/components/legal-page";

export const metadata: Metadata = { title: "Terms and Conditions" };

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms and Conditions"
      sections={[
        ["Using the service", "You must give accurate account details, keep your password safe and be responsible for activity in your account."],
        ["Acceptable use", "Do not send spam, upload unlawful content, access data you have no permission for, or try to disrupt the service."],
        ["Your data", "Your business data remains yours. You allow us to process it only as needed to provide the service."],
        ["AI output", "AI scores, predictions and drafts can be wrong. Review them before acting on them."],
        ["Third-party services", "Connected services have their own terms, and you must have permission to connect each one."],
        ["Availability and liability", "The service is provided as it is, without a guarantee of uninterrupted operation. To the extent the law allows, we are not liable for indirect losses."],
        ["Ending and changes", "You may stop using the service at any time. We may suspend accounts that break these terms, and may update the terms by publishing a new date here."],
      ]}
    />
  );
}
