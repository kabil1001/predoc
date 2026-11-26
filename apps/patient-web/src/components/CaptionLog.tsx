// A short running log of the conversation (captions), newest last, so a patient who missed the
// audio can read what was asked and what they answered.
export interface LogLine {
  who: "predoc" | "patient";
  text: string;
}

export function CaptionLog({ lines }: { lines: LogLine[] }) {
  if (!lines.length) return null;
  return (
    <ol className="caption-log" aria-label="conversation" data-testid="caption-log">
      {lines.slice(-6).map((l, i) => (
        <li key={i} className={`log-${l.who}`}>
          {l.text}
        </li>
      ))}
    </ol>
  );
}
