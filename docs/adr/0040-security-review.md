# 0040. Security review before release, and what it changed

Date: 2026-12-09
Status: accepted (first pass fixed; second pass listed below)

## Context
The application is on the internet with real accounts, and had grown a great deal since its last look at
security: accounts, a free try, job search, running learner code, an AI lesson writer, and reading email.
Milestone 4 begins with a review of all of it. Three reviews were made by reading the code (sign-in and
ownership; email, stored tokens, secrets and logging; untrusted input, files, code execution and the browser
side), and every finding acted on was checked against the code again before anything was changed. Nothing was
run against the hosted site.

## What was found sound
- No way for one account to read or change another's data: every lookup by id is tied to the signed-in person.
- No secret in the repository; nothing sensitive in logs.
- Link tokens are random, stored hashed, single use and short-lived; cookies are HttpOnly, Secure and SameSite=Lax.
- Generated files, file names, the learner-code sandbox, outbound requests and database queries.

## Decisions (first pass)
1. **A Word file's embedded HTML is never rendered.** The preview library would put it in a frame of the page's
   own origin, where a script would act as the signed-in person. `renderAltChunks: false`, and anything a file
   brings that is a frame, object, embed or script is removed. A browser test uploads such a file and fails
   without the fix.
2. **A Word file is measured before it is opened.** A .docx is a zip: a few kilobytes can unpack to millions of
   paragraphs, and the one server is small. `ResumeTextReader.CheckDocx` unpacks the XML parts itself, counting
   (4 MB a part, 12 MB together; a zip's declared sizes are not trusted), and reads the main document once as
   plain XML for its paragraph count (6,000) and depth (128), with DTDs refused. Matching a resume's points to a
   file's paragraphs is a lookup, not a scan of every paragraph for every point.
3. **The web app sends a Content-Security-Policy.** Only this origin may be loaded from or talked to; no frames
   from elsewhere, no plugins, no form posts elsewhere. It is not a strict policy: inline scripts and `eval` are
   allowed, the first because the framework starts each page with them (allowing only those needs every page
   built on request), the second because the lessons run learner code in a sandbox that takes the page's
   policy. A strict policy needs the sandbox served from an address of its own; that is future work.
4. **An account is made from an emailed link wherever email can be sent.** `POST /auth/register` gave a session
   for any address with no proof. It now answers `403 signup_by_email` unless email cannot be sent (there is
   then no other way) or `Auth:PasswordRegistration` is set, which is for tests of older accounts.
5. **An unconfirmed address cannot spend paid services.** Job search and code runs now need a confirmed
   address (`403 email_unconfirmed`), as the AI features already did. Mail is not taken in for, read for, or
   sent to an unconfirmed address, and the morning email cannot be switched on for one.
6. **Places in a paid allowance are taken before the service is asked**, in one statement, and given back only
   if the service failed. Counting afterwards let requests sent together all see the same number.
7. **Reading an email with the AI is an AI run like any other**: it counts against the account's daily number
   and everyone's daily total, beside the mail feature's own number.
8. **A failed AI run is given back only if the provider did not charge for it** (`AiProviderException.NotCharged`:
   not configured, unreachable, or turned away). A refusal, an answer cut short, an unusable answer, a timeout
   and "nothing new to add" have been paid for and count. Otherwise input written to make the AI fail would be
   free and unlimited.
9. **Stored data has ceilings**: 300 resumes an account, 200 earlier versions a resume (the oldest go; this
   settles the open question of trimming versions), and 200 resume files held for sign-ups not yet finished
   (past that the sign-up goes ahead without keeping the file).
10. **HTML in an email is read in one pass.** The patterns used before could be made to look again and again
    at the same text; an email of a few hundred kilobytes from a stranger could hold the server.

## Decisions (second pass, 2026-12-09)
11. **Signing out ends the session on the server.** Each session has an id of its own; signing out records it
    as ended (in the table of link tokens, until the session would have run out anyway), and it is refused from
    then on, in that browser and in any copy of its cookie. Other sessions of the account carry on.
12. **No session outlives 30 days**, however much it is used; unused, 14 days as before. Sessions made before
    this have no start time and end at once: everyone signs in again, one time.
13. **A locked account answers exactly as a wrong password does** (401, the same words), right password or not.
    The words say that several wrong tries lock an account for a while, without saying that this one is locked.
14. **Starting an account answers the same whether or not the address has one.** The owner of an address that
    already has an account gets an email saying someone tried, at most once an hour, with a link to sign in.
15. **A sign-up already started keeps what was first entered.** Starting it again only sends the link again;
    it no longer replaces the name and the resume, which let anyone who knew the address put in their own.
16. **A free try's AI runs are taken in one statement**, as an account's are.
17. **Reading a PDF has a time limit** (15 seconds). It bounds the wait, not the work: the library cannot be
    stopped part-way, so a file built to be slow still occupies a thread until it finishes.
18. **On a server a Gmail permission is never sealed without the key kept outside the database**
    (`Mail:RequireTokenKey`, set in production). Without the key, connecting Gmail is refused.
19. **The morning-run door takes its secret from a header only.** The inbound door still accepts it in the
    address, for a receiving service that can only be given an address.

## Not done yet
- The inbound mail door answers a malformed request before it checks the secret.
- The Gmail permission is not always given up at Google on disconnect, and the person is not told when it was not.
- The OAuth state is not single use.
- The mail feature's own counters (emails taken, readings, checks) are read-then-write; the AI spend behind
  them is bounded by decision 7. A free try's "one job" is also read-then-write.
- The database accepts connections from any Azure resource and the application signs in as its administrator.
  Changing either needs work on the hosted database itself.
- Whether the hosted site sees each visitor's own address (which the free-try and sign-in limits depend on)
  has still not been checked: the hosted logs held no free try to look at.
- A strict content security policy (see decision 3).

## Consequences
- On the hosted site the old "email and password" registration is closed. Accounts made that way before keep working.
- After the second pass is deployed, everyone signs in again once.
- Someone locked out by wrong passwords is no longer told so outright, nor how many minutes are left.
- A run the AI refused, cut short or timed out on now counts against the day's allowance.
- An account at 300 resumes must delete some to make more. Versions older than the latest 200 of a resume are gone.
- The browser tests clear the test account's old resumes at the start of each run.
