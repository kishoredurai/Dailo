import { getDefaults, Lexer, type Token, type Tokens } from "marked";
import { Fragment, type ReactNode } from "react";
import { decodeEntities, lineTag, splitTags } from "@/lib/entry-content";
import { cn } from "@/lib/utils";

const LEXER_OPTIONS = { ...getDefaults(), gfm: true, breaks: true };
const SAFE_HREF_RE = /^(?:https?:|mailto:)/i;

/** An entry's Markdown as React elements; raw HTML in the text is shown as text, never rendered. */
export function EntryContent({ content, className }: { content: string; className?: string }) {
  return <div className={cn("entry-prose", className)}>{renderBlocks(Lexer.lex(content, LEXER_OPTIONS), "b")}</div>;
}

function Tagged({ text }: { text: string }) {
  return splitTags(decodeEntities(text)).map((segment, index) =>
    segment.tag ? (
      <span key={index} className={cn("entry-tag", `entry-tag-${segment.tag}`)}>
        {segment.text}
      </span>
    ) : (
      segment.text
    ),
  );
}

/** A paragraph, highlighted when it carries #blocker or #note. */
function Line({ text, tokens, className }: { text: string; tokens: Token[] | undefined; className?: string }) {
  const tag = lineTag(text);
  return (
    <p className={cn(tag && `entry-line-${tag}`, className) || undefined}>
      {tokens ? renderInline(tokens, "i") : <Tagged text={text} />}
    </p>
  );
}

function renderBlocks(tokens: readonly Token[], key: string): ReactNode[] {
  return tokens.map((token, index) => {
    const k = `${key}.${index}`;
    switch (token.type) {
      case "space":
        return null;
      case "paragraph":
      case "text":
        return <Line key={k} text={token.text} tokens={(token as Tokens.Paragraph | Tokens.Text).tokens} />;
      case "heading":
        return <Line key={k} text={token.text} tokens={(token as Tokens.Heading).tokens} className="font-semibold" />;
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
        return text.tokens ? <Fragment key={k}>{renderInline(text.tokens, k)}</Fragment> : <Tagged key={k} text={text.text} />;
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
