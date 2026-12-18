/** A fact the owner has not sent yet, kept visible so nothing is published with a guess in its place. */
export function Placeholder({ children }: { children: string }) {
  // A fact still to be confirmed shows as "[...]", highlighted; once it is filled in it reads as ordinary text.
  if (!children.startsWith("[")) return <>{children}</>;
  return <mark className="legal-placeholder">{children}</mark>;
}
