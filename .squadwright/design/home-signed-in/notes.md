# Signed-in Home, direction D

`setup.html` (profile done, resume and first job not) and `today.html` (all set up). Both load `../redesign-2/d/style.css` plus `home.css`; add `?dark` for dark mode. Shots in `shots/` (1440×900 light and dark, 390×844 light, plus the phone "New for you" tab).

## What changed and why
| Today's page | Now | Why |
|---|---|---|
| "Welcome" | "Good morning, Avery" + date + one line that says what is left or what waits | Personal, and the line is the page's summary |
| Hero "Tailor a resume to a job" with an "Upload your resume" button, plus a second filled "Open your profile" | One persimmon button per screen: the next unfinished step (Setting up) or the soonest thing that needs you (Today) | Heading and button now say the same thing; nothing competes |
| Get started: 4 steps, step 3 ticked while 1 and 2 were not | 3 steps in dependency order: profile → resume → first job; done ones ticked in mint, the current one in peach ("You are here"), a 3-segment bar "1 of 3 done" | A ticked step can only sit before the current one |
| "Take your first lesson" as step 4 | A quiet "Later, if you like" line under the steps | Not needed to tailor a resume |
| Four tiles (Find jobs, My jobs, Courses, Your resumes) | Removed | They repeated the top navigation |
| "Your applications" below the fold | Today: a compact Saved › Applied › Interviewing › Offer strip beside the greeting, above the fold at 1440×900 and on the phone | The pipeline is visible at a glance |
| Nothing to do while setting up | "Newest jobs for a backend engineer", 3 cards with "Save for later"; saving one completes step 3 | Shows value before the resume is in |

Phone: Today's two columns become a pill tab track (Needs you 4 / New for you 14), not one long stack. Setting up's job cards scroll sideways.

Colour meanings kept: peach = the open task (current step, top item), mint = you have it (done step, prep ready, skills you match), butter = waits for you (reminder due, needs-you count), sky = information (Interviewing, "Next: tomorrow"). Persimmon only on the one main button. Icons from D's hand-drawn set; avatars are pastel initials.

## Data each block uses (all exists in the app)
| Block | Source |
|---|---|
| Greeting name, time of day | Profile first name; client clock |
| Setup steps and their state | Profile (role, skills), resume present, positions count > 0 |
| Newest jobs / New for you | Employer job listings for the profile role, newest first; "8 of 10 of your skills" = listing skills against profile skills |
| Interview with prep ready | Position in stage Interviewing with an interview date + its interview prep record |
| Recruiter reply to answer | Network messages (job emails) with no reply yet |
| Follow-up due | Network reminders due today or overdue |
| Saved, not tailored | Positions in stage Saved with no tailored resume |
| Applications strip | Position counts by stage; small lines from the latest dates |

Order in Needs you: dated items first (interview, then overdue reminders), then replies, then untailored saves; the first item carries the filled button. If nothing needs you, the column says "Nothing waits for you today" and the filled button moves to the first New for you "Tailor my resume".

## Checks (Playwright, measured)
Both states at 1440×900 light and dark and 390×844 light: no sideways overflow, 0 AA text-contrast failures, main button above the fold everywhere. Today fits in 900 px on desktop; Setting up shows the job cards' actions at the fold.

## Build size: S
One Home component rewrite (two states chosen by profile/resume/positions), one setup-steps list, one stage strip, one item row reused for both columns. No new data or API beyond a summary query (counts by stage, due reminders, unanswered messages, untailored saves) that the existing endpoints already return.
