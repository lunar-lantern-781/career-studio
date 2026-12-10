"use client";

import Link from "next/link";
import { hasAccount } from "@/lib/account";
import { useSession } from "./Session";

/** Whether a message is telling someone they need an account for what they just tried. */
export const asksForAccount = (text: string): boolean => /\b(create an account|free try|free tries)\b/i.test(text);

/**
 * A message from the server, shown as it is. When it tells someone without an account that they need one
 * ("The free try has already been used. Create an account to carry on"), the two ways forward follow it as
 * links: creating an account, and signing in for those who already have one. Used wherever such a message can
 * reach a visitor, so that none of them is a dead end.
 */
export function Says({ text }: { text: string | null | undefined }) {
  const session = useSession();
  if (!text) return null;
  const offer = session !== null && session.mode === "accounts" && !hasAccount(session) && asksForAccount(text);
  return (
    <>
      {text}
      {offer && (
        <>
          {" "}
          <span className="account-offer">
            <Link href="/signup">Create an account</Link> or <Link href="/signin">sign in</Link>.
          </span>
        </>
      )}
    </>
  );
}
