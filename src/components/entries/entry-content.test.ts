import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EntryContent } from "@/components/entries/entry-content";

const render = (content: string) => renderToStaticMarkup(createElement(EntryContent, { content }));

describe("EntryContent", () => {
  it("renders paragraphs and lists the way the editor writes them", () => {
    expect(render("Shipped it\n\n- one\n- two\n\n3. three")).toBe(
      '<div class="entry-prose"><p>Shipped it</p><ul><li><p>one</p></li><li><p>two</p></li></ul><ol start="3"><li><p>three</p></li></ol></div>',
    );
  });

  it("renders bold, italic and line breaks", () => {
    expect(render("**bold** and *italic*\nnext line")).toBe(
      '<div class="entry-prose"><p><strong>bold</strong> and <em>italic</em><br/>next line</p></div>',
    );
  });

  it("lists blockers, then notes, under their own headings after the text", () => {
    const html = render("- #blocker waiting on **keys**\n- fine\n\nDeploy done #note check logs");
    const text = html.indexOf("<ul><li><p>fine</p></li></ul>");
    const blockers = html.indexOf('<section class="entry-section entry-section-blocker">');
    const notes = html.indexOf('<section class="entry-section entry-section-note">');

    expect(text).toBeGreaterThan(-1);
    expect(blockers).toBeGreaterThan(text);
    expect(notes).toBeGreaterThan(blockers);
    expect(html).toContain("Blockers</h3><ul><li>waiting on <strong>keys</strong></li></ul>");
    expect(html).toContain("Notes</h3><ul><li>Deploy done check logs</li></ul>");
    expect(html).not.toMatch(/#blocker|#note/);
  });

  it("leaves out sections with nothing in them", () => {
    expect(render("Quiet day")).toBe('<div class="entry-prose"><p>Quiet day</p></div>');
  });

  it("shows HTML as text instead of rendering it", () => {
    const html = render('<img src=x onerror="alert(1)"> and <b>bold</b>');

    expect(html).not.toContain("<img");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;img");
  });

  it("only links to web and mail addresses", () => {
    expect(render("[docs](https://example.com/docs)")).toContain(
      '<a href="https://example.com/docs" target="_blank" rel="noopener noreferrer nofollow">docs</a>',
    );
    expect(render("[click](javascript:alert(1))")).not.toContain("<a");
  });

  it("decodes the entities the editor saves", () => {
    expect(render("a &lt; b &amp; c")).toBe('<div class="entry-prose"><p>a &lt; b &amp; c</p></div>');
  });
});
