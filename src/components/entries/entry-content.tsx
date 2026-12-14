import { getDefaults, Lexer, type Token, type Tokens } from "marked";
import { OctagonAlertIcon, StickyNoteIcon } from "lucide-react";
import { Fragment, type ReactNode } from "react";
import { decodeEntities, entrySections } from "@/lib/entry-content";
import { cn } from "@/lib/utils";

const LEXER_OPTIONS = { ...getDefaults(), gfm: true, breaks: true };
const SAFE_HREF_RE = /^(?:https?:|mailto:)/i;

const SECTIONS = [
  { tag: "blocker", title: "Blockers", icon: OctagonAlertIcon },
  { tag: "note", title: "Notes", icon: StickyNoteIcon },
] as const;

/**
 * An entry's Markdown as React elements: its text, then its #blocker and #note lines
 * under their own headings. Raw HTML in the text is shown as text, never rendered.
 */
export function EntryContent({ content, className }: { content: string; className?: string }) {
  const sections = entrySections(content);
  return (
    <div className={cn("entry-prose", className)}>
      {renderBlocks(Lexer.lex(sections.body, LEXER_OPTIONS), "b")}
      {SECTIONS.map(({ tag, title, icon: Icon }) =>
        sections[tag].length > 0 ? (
          <section key={tag} className={`entry-section entry-section-${tag}`}>
            <h3>
              <Icon aria-hidden />
              {title}
            </h3>
            <ul>
              {sections[tag].map((line, index) => (
                <li key={index}>{renderInline(Lexer.lexInline(line, LEXER_OPTIONS), `${tag}.${index}`)}</li>
              ))}
            </ul>
          </section>
        ) : null,
      )}
    </div>
  );
}

function renderBlocks(tokens: readonly Token[], key: string): ReactNode[] {
  return tokens.map((token, index) => {
    const k = `${key}.${index}`;
    switch (token.type) {
      case "space":
        return null;
      case "paragraph":
      case "text": {
        const inline = (token as Tokens.Paragraph | Tokens.Text).tokens;
        return <p key={k}>{inline ? renderInline(inline, "i") : decodeEntities(token.text)}</p>;
      }
      case "heading":
        return (
          <p key={k} className="font-semibold">
            {renderInline((token as Tokens.Heading).tokens, "i")}
          </p>
        );
      case "list": {
        const list = token as Tokens.List;
        const items = list.items.map((item, itemIndex) => <li key={itemIndex}>{renderBlocks(item.tokens, `${k}.${itemIndex}`)}</li>);
        return list.ordered ? (
          <ol key={k} start={typeof list.start === "number" && list.start !== 1 ? list.start : undefined}>
            {items}
          </ol>
        ) : (
          <ul key={k}>{items}</ul>
        );
      }
      case "blockquote":
        return <blockquote key={k}>{renderBlocks((token as Tokens.Blockquote).tokens, k)}</blockquote>;
      case "code":
        return (
          <pre key={k}>
            <code>{token.text}</code>
          </pre>
        );
      case "hr":
        return <hr key={k} />;
      default:
        return (
          <p key={k} className="whitespace-pre-wrap">
            {decodeEntities(token.raw.trimEnd())}
          </p>
        );
    }
  });
}

function renderInline(tokens: readonly Token[], key: string): ReactNode[] {
  return tokens.map((token, index) => {
    const k = `${key}.${index}`;
    switch (token.type) {
      case "text": {
        const text = token as Tokens.Text;
        return <Fragment key={k}>{text.tokens ? renderInline(text.tokens, k) : decodeEntities(text.text)}</Fragment>;
      }
      case "escape":
        return <Fragment key={k}>{decodeEntities(token.text)}</Fragment>;
      case "strong":
        return <strong key={k}>{renderInline((token as Tokens.Strong).tokens, k)}</strong>;
      case "em":
        return <em key={k}>{renderInline((token as Tokens.Em).tokens, k)}</em>;
      case "del":
        return <del key={k}>{renderInline((token as Tokens.Del).tokens, k)}</del>;
      case "codespan":
        return <code key={k}>{decodeEntities(token.text)}</code>;
      case "br":
        return <br key={k} />;
      case "link": {
        const link = token as Tokens.Link;
        const children = renderInline(link.tokens, k);
        return SAFE_HREF_RE.test(link.href) ? (
          <a key={k} href={link.href} target="_blank" rel="noopener noreferrer nofollow">
            {children}
          </a>
        ) : (
          <Fragment key={k}>{children}</Fragment>
        );
      }
      case "image":
        return <Fragment key={k}>{decodeEntities((token as Tokens.Image).text)}</Fragment>;
      default:
        return <Fragment key={k}>{decodeEntities(token.raw)}</Fragment>;
    }
  });
}
