# ADR 0029 — Searching job listings

Status: accepted · 2026-12-02

## Context
The owner wants the latest jobs shown in the app, so a person can find a job and tailor a resume to it
without leaving. LinkedIn and Indeed offer no public feed; listings have to come from a data service.
The owner chose JSearch (through RapidAPI), which gathers listings from the public job sites and returns
the full description, and chose to offer search to accounts only, starting from the person's profile.
Its free plan allows 200 requests a month, with a hard cap.

## Decision
- **Find jobs** is a page for accounts. It opens with the latest listings for the target role (or current
  title) and place in the profile, and has a search of its own: keywords, location, remote only, and how
  recently posted. Each listing has "Tailor my resume", which fills in the new-job form, and a link to the
  listing itself.
- **One provider behind an interface** (`IJobSearchProvider`, `JSearchProvider`): one request, one page of
  results. The key (`JobSearch:ApiKey`) is a secret kept in user-secrets or the vault. Without one the page
  says search is not set up; nothing else is affected.
- **The allowance is protected three ways.** An identical search (by anyone) within `JobSearch:CacheMinutes`
  (180) is answered from what was kept in `JobSearchResults`. Each account may make
  `JobSearch:DailySearchesPerAccount` (15) new searches a day, and all accounts together
  `JobSearch:MonthlySearches` (190) a month. A search that fails is not counted, and when the service is down
  an older kept result is shown if there is one. A free try may not search.
- **Listings are other people's text.** The provider reduces every field to plain text (tags and control
  characters removed), keeps a link only if it is an http or https address, and cuts long descriptions. The
  page shows them as text, opens links in a new tab without passing the referrer, and says the app has not
  checked them. A description handed to tailoring is treated there as data, as any pasted description is.
- **Privacy.** What is sent to the service is the search itself (keywords, place, filters): no name, email
  address, resume or account. Kept results hold no record of who searched; the counts hold only numbers.
- **Handing a listing to the job form** uses the browser tab's own short-lived storage, taken once: nothing
  is saved until the person creates the job.

## Ordered by the person's skills
Listings are compared with the skills in the person's profile, using the same skill recognition as job
analysis (other names for a skill count). Each listing says which of the skills it names, and the listings
naming most come first; ties keep the service's order. This is done per person when results are returned, not
in what is kept, so kept results stay shareable. It costs no AI and no extra searches. A top strength counts
twice in the order.

The search form keeps the job title and the skills in separate fields (sent to the service as one search;
either alone will do). The opening search is the profile's role with its three leading skills (top strengths first, then by
years), because a role alone ("Senior Software Engineer") brings jobs in any technology. Checked for real: role
plus three skills returned ten listings that all named those skills.

The page shows the most recent listing first by default, with "Best match for my skills" as the other order;
the choice re-orders what is on the page and costs no search.

## Three pages a search, newest first
The service orders by relevance within the period and has no newest-first option, so the ten it returns need
not include the newest. Each search therefore fetches `JobSearch:PagesPerSearch` (3) pages in one request,
30 listings, and the page shows them most recent first. Checked for real: one request with three pages returned
30 different listings and was billed as three requests. So each new search costs three of the month's
allowance (about 63 new searches a month on the free plan); an account's daily count still counts searches.
The page opens on the past 24 hours.

## Tabs by where a listing was found and who posted it
The results are sorted into tabs: All, LinkedIn, Indeed, Dice, Monster, Prime vendors, State and government,
and Direct full time (`JobCategories`). A listing is in the tab of every board it is on (the service lists each
site a job can be applied to on, `apply_options`), and in one employer tab: a staffing firm or prime vendor
(a list of names, plus words such as "staffing"), a public body (its name, or a government jobs site), or
otherwise a full-time job from the employer itself. This is a best guess from the listing's own words.

The tabs sort what one search returned; they do not fetch more. Tried for real and not workable with this
service: naming several vendors in the search returned nothing, as did adding a board's name. Dice, Monster,
Indeed and LinkedIn have no public search API, and neither do the staffing firms' own sites or the states'
job sites, so fuller coverage of those needs either more results from this service (more pages, a paid plan)
or another listings service; that is an open decision.

## Checked against the real service (3 December 2026)
The first searches with a real key showed three differences from the shape this was built on, now handled:
- The search address is `search-v2`; the old `search` answers "does not exist". It is a setting
  (`JobSearch:SearchPath`).
- Listings are under `data.jobs`, not directly under `data`. Both shapes are read.
- Paging is by cursor (`data.cursor`, sent back as `cursor`), not by page number. The cursor is kept with the
  page it came with, so page 2 can only follow a kept page 1; otherwise the person is asked to search again.
- `job_id` is about 400 characters; the short `job_uid` is used as the listing's id.

## Consequences
With the free plan, 190 requests a month at three a search is about two new searches a day across all accounts; caching makes repeated
and popular searches free. More needs the paid plan and a higher `JobSearch:MonthlySearches`.
