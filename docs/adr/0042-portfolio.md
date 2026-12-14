# 0042. A portfolio page at a public address

Date: 2026-12-09
Status: accepted (first slice built; AI writing and a photo are to come)

## Context
The owner asked for a way to make "a nice portfolio" from the resume or from what a person types. Asked how,
they chose: a public link on Career Studio; filled in from the resume first and then edited; and AI writing
offered on request. Until now nothing a person kept here could be read by anyone else. A portfolio is the
first thing strangers can read, so most of what is decided here is about that.

## Decisions
1. **One portfolio an account, at `/p/{name}`.** The name is small letters, digits and hyphens, 3 to 40
   characters, unique, suggested from the person's name, and never one of the application's own words (admin,
   api, signin and the like). A free try has none.
2. **Saved is not public.** A portfolio is public only after "Publish", which says in a dialog exactly what
   becomes readable and asks first. "Take it down" makes it private again at once; the public page is made on
   request each time and never kept, so there is no copy that lingers. An unpublished portfolio answers a
   stranger exactly as one that does not exist.
3. **Publishing needs a confirmed email address.** A public page under an address nobody has proved is theirs
   would be an easy way to pose as someone.
4. **It starts from the resume and profile, and nothing is saved until the person saves.** Taken: name,
   location, summary as the introduction, the profile's target role as the headline, skills (the profile's
   order first), positions with their dates as years and first three points, projects, education, and the
   LinkedIn and website links when they are web addresses. **Never taken: the phone number.** The email address
   is taken but not shown until the person ticks "Show my email address".
5. **The person chooses what shows.** Each project, position and qualification has "Show on the page"; what is
   hidden is not sent to strangers at all (it is removed on the server, not just not drawn).
6. **Everything on the page is text.** Nothing typed is ever treated as markup. A link is kept only if it is an
   ordinary web address (http or https): anything else is refused when saving, and the page checks again
   before making a link. Links open in a new tab and tell the other site nothing (`noopener noreferrer
   nofollow`). Every text and list has a length limit.
7. **Search engines are asked not to list the page unless the person says they may** (`searchable`, off by
   default). The page is still open to anyone who has its address.
8. **Three designs** (modern, classic, minimal; a fourth, interactive, was added by ADR 0045), chosen by the person, in the site's own colours so they work
   in light and dark. The page is drawn on the server, so a link preview and a reader without scripts see it.
9. **What strangers can learn**: only the page. The public answer carries no account id, no email unless
   shown, and nothing about whether an unpublished portfolio exists.
10. **Removed with the account**, and by "Delete portfolio", which frees the address.

## Not built yet
- **AI writing on request** (the owner's third choice): a button to write the introduction and tidy project
  descriptions from the resume's own facts, under tailoring's rules, counted against the AI allowance.
- A photo. It needs storing and serving a file to the public, which deserves its own care.
- Downloading the page as a file to host elsewhere.
- Reporting a page. With open sign-up, a way to report a portfolio and for the owner to take one down is
  needed before this is used widely.

## Consequences
- An address someone gives up (by renaming or deleting) can be taken by someone else, and old links then show
  the new owner's page.
- The page changes when the person saves; it does not follow the resume. "Fill in again from my resume"
  replaces what is in the form.

## Amendment: the editor in parts, beside its preview (2026-12-12)

The editor no longer stacks its seven parts in one long form. They are tabs (About you, Contact, Skills,
Projects, Experience, Education, Design), one shown at a time; a problem found on saving opens the tab it is in.
From 1200 pixels wide the live preview sits beside the form, as in the resume editor; narrower, Edit and
Preview choose which is shown. In the preview the portfolio's title is a second-level heading (it looks the
same), so the screen has one main heading; on the public page it is the main heading.
