import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { Placeholder } from "@/components/Placeholder";
import { SUPPORT_EMAIL } from "@/lib/copy";
import { DELETION_DAYS, BACKUP_DAYS, LAST_UPDATED, LINK_EXPIRY_DAYS } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <LegalPage title="Privacy">
      <section aria-labelledby="p-collect">
        <h2 id="p-collect">What we collect</h2>
        <p>
          Your email address and password (the password is stored hashed, never as typed) when you create an account; the resumes, job descriptions,
          profile, notes and lesson progress you provide; and the counts needed to run the service, such as how many AI runs and job searches an account
          has used today. One cookie keeps you signed in. We use no advertising or analytics trackers.
        </p>
        <p>
          A free try, without an account, works the same way, but its session and everything made in it are deleted after a day.
        </p>
      </section>

      <section aria-labelledby="p-ai">
        <h2 id="p-ai">How AI is used</h2>
        <p>
          Some features send text to OpenAI, which processes it under its own terms. What is sent depends on the feature. When the AI is not switched
          on in a copy of Career Studio, built-in rules do the work instead and nothing is sent.
        </p>
        <ul>
          <li>
            <strong>Reading a resume you upload:</strong> the full text of the file is sent, including your name and contact details.
          </li>
          <li>
            <strong>Analyzing a job:</strong> the job title, the company name if you gave one, and the job description (cut if very long), and your current
            title, target role, seniority and skills (name, level, years, whether a top strength). Not your name, contact details or your own current company.
          </li>
          <li>
            <strong>Researching a company:</strong> only the company name and job title, which OpenAI searches on the web. Nothing about you.
          </li>
          <li>
            <strong>Tailoring a resume:</strong> the job title, company name and description (cut if very long); any keywords and notes you wrote, and
            notes on a position you added; and what the AI reads about you: your base resume&apos;s summary, skill groups and every position (title,
            employer, client, dates and bullet points), your current title, target role, seniority and skills (name, level, years, top strength), what the
            job asks for and whether your profile covers it, any company research, and the earlier changes you accepted or rejected (the wording before and
            after, and your answer). Not sent: your name, email, phone, location and links, and your education, projects and certifications.
          </li>
          <li>
            <strong>Writing a reply:</strong> the job as above; your current title, resume summary, positions (title, employer, dates), top skills, the points
            under your latest positions, which job requirements your profile covers, and the standing answers you entered (work authorization, availability,
            location); and the recruiter&apos;s email if you pasted it. Your own name and contact details are not sent.
          </li>
          <li>
            <strong>Preparing for an interview:</strong> the job (title, company name if given, description), and your current title, target role, seniority,
            skills (name, level, years, top strength) and the points under your latest positions. Not your resume summary, standing answers, name or contact
            details. Asking for a deeper explanation or a full answer sends the job description and the topic or question with the same facts about your work.
          </li>
          <li>
            <strong>Writing a network message:</strong> the name, title and company of the contact, the job, and the same facts about you as a reply. Your own
            name and contact details are not sent.
          </li>
          <li>
            <strong>Reading a job email (when you use the email features):</strong> the subject, the sender&apos;s name and the text of the email (cut if
            very long). The text can include names, email addresses and phone numbers from signatures and quoted replies. Nothing from your profile.
          </li>
          <li>
            <strong>Writing lessons (the site owner only):</strong> the course, module, topic and titles of existing lessons. No personal data.
          </li>
        </ul>
        <p>
          OpenAI is asked not to store any of these requests. We keep a record of how long each AI call took and how many tokens it used. What was sent and what came back is not kept in that record.
        </p>
      </section>

      <section aria-labelledby="p-keep">
        <h2 id="p-keep">What we keep</h2>
        <p>
          A resume file you upload on your profile is kept only if you save it as your base resume. A file you upload for one job is saved with your
          resumes. A kept Word or PDF file is used to show it back to you, to download it unchanged, and (for Word) to keep its formatting in tailored
          copies where every change can be placed in it. Tailored resumes you create are kept in your account until you delete them. Files made for
          download are available for a limited time: links expire after <Placeholder>{LINK_EXPIRY_DAYS}</Placeholder>.
        </p>
        <p>The resume, profile and jobs are stored in our database without extra encryption. Gmail connections are stored encrypted.</p>
      </section>

      <section aria-labelledby="p-email">
        <h2 id="p-email">Email features</h2>
        <p>You can use job emails in two ways. Neither can send email from your account.</p>
        <ul>
          <li>
            <strong>Forwarding:</strong> you get a private address. Career Studio sees only the emails you forward to it, never the rest of your mailbox.
            An email that is a job requirement is kept (who sent it, the subject and the text) until you delete it. Any other forwarded email is read once to
            decide and dropped.
          </li>
          <li>
            <strong>Connecting Gmail:</strong> Google asks you to allow two permissions. One is read-only access to your Gmail (gmail.readonly), used to look
            at new inbox emails: up to 25 each time, leaving out Promotions and social mail unless you switch Promotions on. The other is Google&apos;s
            compose permission (gmail.compose), which Google words as &ldquo;manage drafts and send emails&rdquo;. Career Studio uses it only to leave a prepared
            reply in your Gmail as a draft. It has no way to send, change or delete mail: you send from Gmail yourself.
          </li>
        </ul>
        <p>
          Career Studio&apos;s use and transfer of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Gmail data is used only to find job emails and leave reply drafts for you. It is not used for
          advertising, not sold, not used to train AI models, and not read by people unless you ask us for help with it, it is needed for security, or the
          law requires it.
        </p>
        <p>
          To disconnect, open Job emails and choose Disconnect: the permission is given up with Google. Choosing &ldquo;Delete everything kept about my
          email&rdquo; also deletes every requirement found, switches off the morning email and replaces your forwarding address, so the old one stops
          working. You can also remove access in your Google account&apos;s security settings.
        </p>
      </section>

      <section aria-labelledby="p-choices">
        <h2 id="p-choices">Your choices</h2>
        <p>
          You can delete your account and its data at any time from Settings (it asks for your password), or by emailing{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Deleting from Settings removes your profile, resumes with their files, jobs, analyses,
          tailoring, replies, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after{" "}
          <Placeholder>{BACKUP_DAYS}</Placeholder>. Requests by email are done within <Placeholder>{DELETION_DAYS}</Placeholder>.
        </p>
      </section>

      <section aria-labelledby="p-never">
        <h2 id="p-never">What we never do</h2>
        <p>
          We do not sell your data. Career Studio never applies for a job or emails a recruiter for you. It does not add experience, skills or points to
          your resume that you have not confirmed.
        </p>
      </section>

      <section aria-labelledby="p-contact">
        <h2 id="p-contact">Contact</h2>
        <p>
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> · Last updated <Placeholder>{LAST_UPDATED}</Placeholder>.
        </p>
      </section>
    </LegalPage>
  );
}
