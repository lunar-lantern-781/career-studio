/** A fact the owner has not sent yet, kept visible so nothing is published with a guess in its place. */
export function Placeholder({ children }: { children: string }) {
  return <mark className="legal-placeholder">{children}</mark>;
}
