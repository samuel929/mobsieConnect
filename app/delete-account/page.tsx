import Link from "next/link";
import RequestForm from "./RequestForm";

export const metadata = { title: "Delete your account | Mobsie Connect" };

const email = "info@mobsiekids.co.za";
const subject = "Mobsie Connect account deletion request";
const body = "Please delete my Mobsie Connect account and associated personal data. Please confirm which records must be kept and for how long.";

export default function DeleteAccountPage() {
  return (
    <main style={{ background: "#f8f4ec", minHeight: "100vh", padding: "40px 16px", color: "#163936", lineHeight: 1.65 }}>
      <article style={{ maxWidth: 720, margin: "auto", background: "white", borderRadius: 24, padding: "clamp(20px, 5vw, 48px)", overflowWrap: "anywhere" }}>
        <strong style={{ color: "#00766b" }}>Mobsie Connect</strong>
        <h1 style={{ lineHeight: 1.15 }}>Request account deletion</h1>
        <p>You can request deletion without signing in or reinstalling the app.</p>
        <ol style={{ paddingLeft: 22 }}>
          <li>Use the email address linked to your parent account.</li>
          <li>Email <strong>{email}</strong> with the subject “{subject}”. Ask us to delete your account and associated personal data.</li>
          <li>Send the email. We may need to verify your identity. Never include passwords, payment details or a child’s documents.</li>
        </ol>
        <RequestForm />
        <p>Need help? Email {email} to request deletion. Never include passwords, payment details or a child’s documents.</p>
        <a href={`mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}
          style={{ display: "inline-block", background: "#00766b", color: "white", padding: "12px 22px", borderRadius: 30, fontWeight: 700 }}>
          Open email draft
        </a>
        <p>Opening the draft does not send the request or delete your account.</p>
        <h2>What happens to your data?</h2>
        <p>The request covers your sign-in details, parent profile, contact information and other personal data linked to your account. Once deleted, you can no longer sign in with this account.</p>
        <p>After review, we remove your sign-in details, parent profile contact details, parent messages, feedback and notification tokens. You will no longer be able to sign in. A reference remains for linked records and the deletion log.</p>
        <p>School records such as enrolment and attendance, and financial records such as invoices and payments, may need to be kept separately for educational or legal purposes. Retention depends on the record and the applicable obligation. Ask us to confirm the retention period for your records in your request.</p>
        <p>To withdraw a learner from school, contact the school separately.</p>
        <Link href="/privacy">Privacy policy</Link> · <Link href="/support">Support</Link>
      </article>
    </main>
  );
}