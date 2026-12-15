/**
 * A flat two-colour ring: mint for the share covered, a quiet track for the rest. The number and the label are
 * real text; the ring itself is decorative. The wrapper keeps the spoken label ("82 percent match").
 */
export function MatchRing({ score, label }: { score: number; label: string }) {
  const value = Math.max(0, Math.min(100, Math.round(score)));
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="score match-ring" aria-label={`${value} percent match`}>
      <svg className="ring" viewBox="0 0 120 120" aria-hidden="true" focusable="false">
        <circle className="ring-track" cx="60" cy="60" r={r} />
        <circle className="ring-fill" cx="60" cy="60" r={r} strokeDasharray={`${(c * value) / 100} ${c}`} transform="rotate(-90 60 60)" />
      </svg>
      <span className="ring-text">
        <span className="score-number">{value}%</span>
        <span className="score-label">{label}</span>
      </span>
    </div>
  );
}
