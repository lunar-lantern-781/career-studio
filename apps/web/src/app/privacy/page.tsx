import type { Metadata } from "next";
import { LegalPage } from "@/components/LegalPage";
import { Placeholder } from "@/components/Placeholder";
import { SUPPORT_EMAIL } from "@/lib/copy";
import { DELETION_DAYS, BACKUP_DAYS, LAST_UPDATED, SENDING_NOT_ON_YET } from "@/lib/legal";

export const metadata: Metadata = { title: "Privacy" };

export default function Page() {
  return (
    <LegalPage title="Privacy">
      <section aria-labelledby="p-collect">
        <h2 id="p-collect">What we collect</h2>
        <p>
          Your email address and password (the password is stored hashed, never as typed) when you create an account; the resumes, job descriptions,
          profile, notes and lesson progress you provide; your network contacts and messages, portfolio and standing answers; and, if you use the email features, job emails and your Gmail connection; and the counts needed to run the service, such as how many AI runs and job searches an account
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
            location); and the recruiter&apos;s email, whether you pasted it or the job came from it. Your own name and contact details are not sent.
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
            <strong>Finding jobs by meaning:</strong> the words in the job search box, which you type or which are filled in from your target role, and
            the public title and description of a job you open from the search. For a job you added yourself or from an email, only its title is sent,
            with any email address, phone number or link taken out. Its description, your notes and the recruiter&apos;s details are not sent. OpenAI
            turns the text into numbers that Career Studio uses to compare jobs. Your name, contact details and resume are not sent.
          </li>
          <li>
            <strong>Writing lessons (the site owner only):</strong> the course, module, topic and titles of existing lessons. No personal data.
          </li>
        </ul>
        <p>
          OpenAI is asked not to store these requests, except those for finding jobs by meaning, where that setting is not used. We keep a record of how long each AI call took and how many tokens it used. What was sent and what came back is not kept in that record.
        </p>
      </section>

      <section aria-labelledby="p-other">
        <h2 id="p-other">Other services</h2>
        <p>
          Some features use other services, where they are switched on: searching for jobs sends your search words, location and filters to JSearch through RapidAPI; running code in a lesson sends that code to Judge0 through RapidAPI. Emails from Career Studio to you are delivered by ZeptoMail, which receives your address and the message.
        </p>
      </section>

      <section aria-labelledby="p-keep">
        <h2 id="p-keep">What we keep</h2>
        <p>
          A resume file you upload on your profile is kept only if you save it as your base resume. A file you upload for one job is saved with your
          resumes. A kept Word or PDF file is used to show it back to you, to download it unchanged, and (for Word) to keep its formatting in tailored
          copies where every change can be placed in it. Tailored resumes you create are kept in your account until you delete them. Files you download are made when you ask for them and are not kept.
        </p>
        <p>The resume, profile and jobs are stored in our database without extra encryption. Gmail connections are stored encrypted.</p>
      </section>

      <section aria-labelledby="p-email">
        <h2 id="p-email">Email features</h2>
        <p>You can use job emails in two ways. Career Studio sends email from your account only when you preview one reply and press Send on it. It never sends anything else, never sends on its own, and never applies for jobs for you.</p>
        <p>{SENDING_NOT_ON_YET}</p>
        <ul>
          <li>
            <strong>Forwarding:</strong> you get a private address. Career Studio sees only the emails you forward to it, never the rest of your mailbox.
            An email that is a job requirement is kept (who sent it, the subject and the text) until you choose &ldquo;Delete everything kept about my email&rdquo; or delete your account. Any other forwarded email, except the code and link from Gmail&apos;s forwarding confirmation, is read once to
            decide and dropped.
          </li>
          <li>
            <strong>Connecting Gmail:</strong> Google asks you to allow two permissions. One is read-only access to your Gmail (gmail.readonly), used to look
            at new inbox emails: up to 25 each time, leaving out Promotions and social mail, and up to 25 more from Promotions if you switch it on. The other is Google&apos;s
            compose permission (gmail.compose), which Google words as &ldquo;manage drafts and send emails&rdquo;. Career Studio uses it to leave a prepared
            reply, or a network message when you ask for it, in your Gmail as a draft and, once sending is switched on, to send that one reply when you preview it and press Send (and confirm the address). It then sends one reply at a time,
            with your tailored resume attached, and has no way to change or delete mail.
          </li>
        </ul>
        <p>
          Career Studio&apos;s use and transfer of information received from Google APIs adheres to the{" "}
          <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer">
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Gmail data is used only to find job emails, to prepare your resume and reply for them (with OpenAI, as described above), to leave drafts of replies, and of network messages when you ask, in your Gmail, and, where sending is switched on, to send the one reply you preview and press Send on. It is not used for
          advertising, not sold, not used to train AI models, and not read by people unless you ask us for help with it, it is needed for security, or the
          law requires it.
        </p>
        <p>
          When you send a reply from here, we keep a record of it: who it went to, the subject, the name of the resume that was attached, when it was
          sent, whether it was sent, Gmail&apos;s id for the message, and which job and job email it was for. Tries that failed are recorded too.
          Deleting the job or disconnecting Gmail does not remove the record. The message text is not in the record; only a one-way code made from the
          text is kept, so that a repeated press is recognised. Records are kept for 12 months and then deleted, and they are deleted at once if you
          delete your account. Backups age out after <Placeholder>{BACKUP_DAYS}</Placeholder>.
        </p>
        <p>
          To disconnect, open Me, then Email, and choose Disconnect: the permission is given up with Google. Choosing &ldquo;Delete everything kept about
          my email&rdquo; also deletes every requirement found and every record of a reply sent from here, switches off the morning email and replaces
          your forwarding address, so the old one stops working. Of the send records, any from the last day are blanked at once (the address, subject,
          resume name, Gmail id and job are removed) and deleted within about a day. Until then we keep only your account, the time and the result,
          to hold the limits on sending and to hold sending back if one was not confirmed. Jobs you already added stay, with the email text and reply saved
          in them; delete a job to remove those. You can also remove access in your Google account&apos;s security settings.
        </p>
      </section>

      <section aria-labelledby="p-choices">
        <h2 id="p-choices">Your choices</h2>
        <p>
          You can delete your account and its data at any time from Me, then Account (it asks for your password), or by emailing{" "}
          <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>. Deleting from Account removes your profile, resumes with their files, jobs, analyses,
          tailoring, replies, records of replies sent, network contacts and messages, portfolio, Gmail connection, lesson progress, job emails and daily counts from the live service at once. Copies in database backups age out after{" "}
          <Placeholder>{BACKUP_DAYS}</Placeholder>. Requests by email are done within <Placeholder>{DELETION_DAYS}</Placeholder>.
        </p>
      </section>

      <section aria-labelledby="p-never">
        <h2 id="p-never">What we never do</h2>
        <p>
          We do not sell your data. Career Studio never applies for a job for you, and never emails a recruiter on its own: the only email it ever sends from your account is the one reply you preview and press Send on. It does not add experience, skills or points to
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
