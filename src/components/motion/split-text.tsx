import { Fragment } from "react";

type SplitTextProps = {
  text: string;
  /**
   * Letters suit short Latin strings like the wordmark. Words are safe for any
   * script, because splitting some scripts into letters breaks how they render.
   */
  by?: "word" | "letter";
  /** Seconds before the first piece appears. */
  delay?: number;
  /** Seconds between pieces. */
  stagger?: number;
  className?: string;
};

/** Reveals text piece by piece. Screen readers get the plain string. */
export function SplitText({ text, by = "word", delay = 0, stagger, className }: SplitTextProps) {
  const step = stagger ?? (by === "letter" ? 0.04 : 0.08);
  const words = text.split(" ");
  const pieces = words.map((word) => (by === "letter" ? Array.from(word) : [word]));
  const firstIndex = pieces.map((_, i) => pieces.slice(0, i).reduce((count, piece) => count + piece.length, 0));

  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {pieces.map((word, w) => (
          <Fragment key={w}>
            {w > 0 && " "}
            <span className="inline-block whitespace-nowrap">
              {word.map((piece, p) => (
                <span
                  key={p}
                  className="inline-block animate-letter"
                  style={{ animationDelay: `${delay + (firstIndex[w] + p) * step}s` }}
                >
                  {piece}
                </span>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </span>
  );
}
