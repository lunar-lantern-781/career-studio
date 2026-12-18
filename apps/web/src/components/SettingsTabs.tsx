"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Tabs } from "./Tabs";
import { AccountSettings } from "./AccountSettings";
import { AcquisitionCenter } from "./AcquisitionCenter";
import { AiAllowance } from "./AiAllowance";
import { AiUsage } from "./AiUsage";
import { JobSources } from "./JobSources";
import { useSession } from "./Session";

const TABS = [
  { id: "account", label: "Account" },
  { id: "sources", label: "Job sources" },
  { id: "acquisition", label: "Acquisition" },
  { id: "usage", label: "AI usage" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/**
 * Settings without a long page to scroll: the account and its AI allowance side by side, and the owner's
 * parts (job sources, acquisition, AI usage) each under a tab of its own. Someone who is not the owner has only the
 * first part, with no tabs. The address says which tab (#sources), so a link, a reload or Back returns to it. Email is not here: it lives at
 * /me/email, and an old link to this page's #email goes there.
 */
export function SettingsTabs() {
  const owner = useSession()?.owner === true;
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("account");
  const refs = useRef<Partial<Record<Tab, HTMLButtonElement | null>>>({});

  useEffect(() => {
    // The old Email tab: its address is /me/email now (the query, such as Google's ?gmail=, goes with it).
    if (window.location.hash === "#email") return router.replace(`/me/email${window.location.search}`);
    const named = TABS.find((t) => `#${t.id}` === window.location.hash);
    if (named) setTab(named.id);
  }, [router]);

  const choose = (next: Tab, focus = false) => {
    setTab(next);
    window.history.replaceState(null, "", next === "account" ? window.location.pathname : `#${next}`);
    if (focus) refs.current[next]?.focus();
  };
  const tabs = owner ? TABS : TABS.filter((t) => t.id === "account");
  const shown: Tab = tabs.some((t) => t.id === tab) ? tab : "account";

  const account = (
    <div className="settings-pair">
      <AccountSettings />
      <AiAllowance />
    </div>
  );
  return (
    <>
      {tabs.length > 1 && (
      <Tabs
        label="Settings"
        tabs={tabs}
        value={shown}
        onChange={(id) => choose(id as Tab)}
        tabRef={(id, el) => {
          refs.current[id as Tab] = el;
        }}
        tabPrefix="settings-tab"
        panelPrefix="settings-panel"
      />
      )}
      <div className="tab-panel" role="tabpanel" id="settings-panel-account" {...(tabs.length > 1 ? { "aria-labelledby": "settings-tab-account" } : { "aria-label": "Account" })} hidden={shown !== "account"}>
        {account}
      </div>
      {owner && (
        <>
      <div className="tab-panel" role="tabpanel" id="settings-panel-sources" aria-labelledby="settings-tab-sources" hidden={shown !== "sources"}>
        <JobSources />
      </div>
      {/* Counted afresh each time the tab is opened. */}
      <div className="tab-panel" role="tabpanel" id="settings-panel-acquisition" aria-labelledby="settings-tab-acquisition" hidden={shown !== "acquisition"}>
        {shown === "acquisition" && <AcquisitionCenter />}
      </div>
      <div className="tab-panel" role="tabpanel" id="settings-panel-usage" aria-labelledby="settings-tab-usage" hidden={shown !== "usage"}>
        <AiUsage />
      </div>
        </>
      )}
    </>
  );
}
