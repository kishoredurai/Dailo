"use client";

import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { type EditorState, Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { Placeholder } from "@tiptap/extensions";
import { type Editor, EditorContent, Extension, useEditor, useEditorState } from "@tiptap/react";
import {
  BoldIcon,
  ClockIcon,
  HashIcon,
  ItalicIcon,
  ListIcon,
  ListOrderedIcon,
  OctagonAlertIcon,
  PilcrowIcon,
  StickyNoteIcon,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { ENTRY_INPUT_RULES, entryExtensions } from "@/components/entries/entry-extensions";
import { formatDuration } from "@/lib/duration";
import {
  ENTRY_TAGS,
  type EntryTag,
  findEntryTokens,
  leadingTag,
  lineTag,
  retagLine,
  splitTags,
  tokenRemovalRange,
  tokenRemovalRanges,
} from "@/lib/entry-content";
import { projectSlug } from "@/lib/projects";
import { parseDuration, type QuickEntryProject, suggestProjects } from "@/lib/quick-entry";
import { cn } from "@/lib/utils";

export type EntryEditorHandle = {
  getMarkdown: () => string;
  /** Lifts any @project and #duration tokens still in the text out of it, returning what they set. */
  takeTokens: () => { project: QuickEntryProject | null; minutes: number };
  setContent: (markdown: string) => void;
  focus: () => void;
};

type EntryEditorProps = {
  ref?: React.Ref<EntryEditorHandle>;
  initialContent: string;
  projects: readonly QuickEntryProject[];
  placeholder: string;
  label: string;
  invalid?: boolean;
  onProject: (project: QuickEntryProject) => void;
  onAddMinutes: (minutes: number) => void;
  onSubmit: (keepOpen: boolean) => void;
  /** Lets the surrounding dialog close the suggestions on Escape instead of closing itself. */
  escapeHandlerRef?: React.RefObject<() => boolean>;
};

const DURATION_PRESETS = ["15m", "30m", "45m", "1h", "1h30m", "2h", "3h", "4h"];
const DEFAULT_DURATIONS = ["30m", "1h", "2h"];
const TAG_HINTS: Record<EntryTag, string> = { blocker: "Highlight a blocker", note: "Highlight a note" };

type CaretToken = { sigil: "@" | "#"; query: string; from: number; to: number };

type Suggestion =
  | { kind: "project"; key: string; label: string; hint: string; project: QuickEntryProject }
  | { kind: "duration"; key: string; label: string; hint: string; minutes: number }
  | { kind: "tag"; key: string; label: string; hint: string; tag: EntryTag };

/** Text of a line, with each hard break as "\n" so offsets match document positions. */
const lineText = (node: ProseMirrorNode) => node.textBetween(0, node.content.size, undefined, "\n");

/** The @ or # token around the caret, for suggestions. */
function caretToken(state: EditorState): CaretToken | null {
  const { selection } = state;
  if (!selection.empty) return null;
  const { $from } = selection;
  if (!$from.parent.isTextblock || $from.parent.type.spec.code) return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\n");
  const match = /(?<!\S)([@#])([^\s@#]*)$/u.exec(before);
  if (!match) return null;
  const after = $from.parent.textBetween($from.parentOffset, $from.parent.content.size, undefined, "\n");
  const rest = /^[^\s@#]*/u.exec(after)?.[0] ?? "";
  return {
    sigil: match[1] as CaretToken["sigil"],
    query: match[2],
    from: $from.pos - match[0].length,
    to: $from.pos + rest.length,
  };
}

function suggestionsFor(token: CaretToken, projects: readonly QuickEntryProject[]): Suggestion[] {
  if (token.sigil === "@") {
    return suggestProjects(token.query, projects).map((project) => ({
      kind: "project",
      key: project.id,
      label: project.name,
      hint: `@${projectSlug(project.name)}`,
      project,
    }));
  }
  const query = token.query.toLowerCase();
  const tags: Suggestion[] = ENTRY_TAGS.filter((tag) => tag.startsWith(query)).map((tag) => ({
    kind: "tag",
    key: tag,
    label: `#${tag}`,
    hint: TAG_HINTS[tag],
    tag,
  }));
  const values = query ? DURATION_PRESETS.filter((preset) => preset.startsWith(query)) : [...DEFAULT_DURATIONS];
  const typed = parseDuration(query);
  if (typed !== null && !values.some((value) => parseDuration(value) === typed)) values.unshift(query);
  const durations: Suggestion[] = values.map((value) => {
    const minutes = parseDuration(value) ?? 0;
    return { kind: "duration", key: value, label: `#${value}`, hint: `Add ${formatDuration(minutes)}`, minutes };
  });
  return [...tags, ...durations].slice(0, 6);
}

/** Whether Enter should take the highlighted suggestion rather than start a new line. */
function enterPicks(token: CaretToken) {
  if (token.sigil === "@") return true;
  const query = token.query.toLowerCase();
  if (ENTRY_TAGS.some((tag) => tag === query)) return false;
  return query !== "" && (parseDuration(query) !== null || ENTRY_TAGS.some((tag) => tag.startsWith(query)));
}

function tagDecorations(doc: ProseMirrorNode) {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    const text = lineText(node);
    const tag = lineTag(text);
    if (tag) decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: `entry-line-${tag}` }));
    let offset = pos + 1;
    for (const segment of splitTags(text)) {
      if (segment.tag) {
        decorations.push(
          Decoration.inline(offset, offset + segment.text.length, { class: `entry-tag entry-tag-${segment.tag}` }),
        );
      }
      offset += segment.text.length;
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

const tagHighlightKey = new PluginKey<DecorationSet>("entryTagHighlight");

/** Highlights lines marked #blocker or #note while writing, the same way entries show them. */
const TagHighlight = Extension.create({
  name: "entryTagHighlight",
  addProseMirrorPlugins() {
    return [
      new Plugin<DecorationSet>({
        key: tagHighlightKey,
        state: {
          init: (_, { doc }) => tagDecorations(doc),
          apply: (tr, decorations) => (tr.docChanged ? tagDecorations(tr.doc) : decorations),
        },
        props: {
          decorations: (state) => tagHighlightKey.getState(state),
        },
      }),
    ];
  },
});

/** Every complete token in the document, removed in one step. */
function takeTokens(editor: Editor, projects: readonly QuickEntryProject[]) {
  const removals: { from: number; to: number }[] = [];
  let project: QuickEntryProject | null = null;
  let minutes = 0;
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    if (node.type.spec.code) return false;
    const text = lineText(node);
    const tokens = findEntryTokens(text, projects);
    for (const token of tokens) {
      if (token.kind === "project") project = token.project;
      else minutes += token.minutes;
    }
    for (const range of tokenRemovalRanges(text, tokens)) {
      removals.push({ from: pos + 1 + range.from, to: pos + 1 + range.to });
    }
    return false;
  });
  if (removals.length > 0) {
    const tr = editor.state.tr;
    for (const { from, to } of removals.reverse()) tr.delete(from, to);
    editor.view.dispatch(tr);
  }
  return { project, minutes };
}

/** Makes every selected line start with `tag`, or removes it when they all already do. */
function toggleLineTag(editor: Editor, tag: EntryTag) {
  const { state } = editor;
  const lines: { pos: number; text: string }[] = [];
  state.doc.nodesBetween(state.selection.from, state.selection.to, (node, pos) => {
    if (!node.isTextblock) return true;
    if (!node.type.spec.code) lines.push({ pos, text: lineText(node) });
    return false;
  });
  const target = lines.every((line) => leadingTag(line.text) === tag) ? null : tag;
  const tr = state.tr;
  for (const line of lines.reverse()) {
    const { remove, insert } = retagLine(line.text, target);
    const start = line.pos + 1;
    if (remove) tr.delete(start, start + remove);
    if (insert) tr.insert(start, state.schema.text(insert));
  }
  editor.view.dispatch(tr);
  editor.commands.focus();
}

export function EntryEditor({
  ref,
  initialContent,
  projects,
  placeholder,
  label,
  invalid,
  onProject,
  onAddMinutes,
  onSubmit,
  escapeHandlerRef,
}: EntryEditorProps) {
  const listboxId = useId();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [token, setToken] = useState<CaretToken | null>(null);
  const [anchor, setAnchor] = useState<{ top: number; left: number } | null>(null);
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [navigated, setNavigated] = useState(false);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);

  const suggestions = token ? suggestionsFor(token, projects) : [];
  const open = focused && token !== null && suggestions.length > 0 && dismissedAt !== token.from;
  const highlighted = Math.min(activeIndex, suggestions.length - 1);

  // ProseMirror keeps the handlers it was created with, so they read the latest render through this.
  const latest = useRef({ open, suggestions, highlighted, navigated, token, projects, onProject, onAddMinutes, onSubmit });
  useLayoutEffect(() => {
    latest.current = { open, suggestions, highlighted, navigated, token, projects, onProject, onAddMinutes, onSubmit };
  });

  const trackedToken = useRef<CaretToken | null>(null);
  function track(editor: Editor) {
    const next = caretToken(editor.state);
    const previous = trackedToken.current;
    if (previous?.from !== next?.from || previous?.query !== next?.query) {
      setActiveIndex(0);
      setNavigated(false);
    }
    trackedToken.current = next;
    setToken(next);

    const wrapper = wrapperRef.current;
    if (!next || !wrapper) return setAnchor(null);
    const coords = editor.view.coordsAtPos(next.from);
    const box = wrapper.getBoundingClientRect();
    setAnchor({ top: coords.bottom - box.top + 6, left: Math.max(0, Math.min(coords.left - box.left, box.width - 288)) });
  }

  function pick(view: EditorView, suggestion: Suggestion) {
    const current = latest.current.token;
    if (!current) return;
    const { state } = view;
    if (suggestion.kind === "tag") {
      view.dispatch(state.tr.insertText(`#${suggestion.tag} `, current.from, current.to));
    } else {
      const $from = state.doc.resolve(current.from);
      const blockStart = $from.start();
      const text = lineText($from.parent);
      const span = { start: current.from - blockStart, end: current.to - blockStart };
      const range = text.slice(span.end).trim() ? tokenRemovalRange(text, span) : { from: span.start, to: span.end };
      view.dispatch(state.tr.delete(blockStart + range.from, blockStart + range.to));
      if (suggestion.kind === "project") latest.current.onProject(suggestion.project);
      else latest.current.onAddMinutes(suggestion.minutes);
    }
    view.focus();
  }

  const editor = useEditor({
    extensions: [...entryExtensions(), Placeholder.configure({ placeholder }), TagHighlight],
    content: initialContent,
    contentType: "markdown",
    enableInputRules: ENTRY_INPUT_RULES,
    autofocus: "end",
    immediatelyRender: true,
    editorProps: {
      attributes: {
        class: "entry-prose max-h-[45vh] min-h-28 overflow-y-auto px-4 py-3 text-[15px]",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        "aria-autocomplete": "list",
        "aria-controls": listboxId,
      },
      handleKeyDown(view, event) {
        const state = latest.current;
        if (state.open && state.token) {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            const step = event.key === "ArrowDown" ? 1 : -1;
            setActiveIndex((state.highlighted + step + state.suggestions.length) % state.suggestions.length);
            setNavigated(true);
            return true;
          }
          const modified = event.metaKey || event.ctrlKey || event.altKey;
          if (event.key === "Tab" || (event.key === "Enter" && !modified && (state.navigated || enterPicks(state.token)))) {
            pick(view, state.suggestions[state.highlighted]);
            return true;
          }
          if (event.key === "Escape") {
            setDismissedAt(state.token.from);
            return true;
          }
        }
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.isComposing) {
          state.onSubmit(event.shiftKey);
          return true;
        }
        return false;
      },
      handleTextInput(view, from, to, text) {
        if (text !== " " || from !== to) return false;
        const $from = view.state.doc.resolve(from);
        if (!$from.parent.isTextblock || $from.parent.type.spec.code) return false;
        const before = $from.parent.textBetween(0, $from.parentOffset, undefined, "\n");
        const match = /(?<!\S)[@#][^\s@#]+$/u.exec(before);
        if (!match) return false;
        const [found] = findEntryTokens(match[0], latest.current.projects);
        // A token ending in punctuation stays put until saving, so "#1h," doesn't leave a stray comma.
        if (!found || found.end !== match[0].length) return false;
        view.dispatch(view.state.tr.delete(from - match[0].length, from));
        if (found.kind === "project") latest.current.onProject(found.project);
        else latest.current.onAddMinutes(found.minutes);
        return true;
      },
    },
    onTransaction: ({ editor }) => track(editor),
    onFocus: ({ editor }) => {
      setFocused(true);
      track(editor);
    },
    onBlur: () => setFocused(false),
  });

  useLayoutEffect(() => {
    if (!escapeHandlerRef) return;
    escapeHandlerRef.current = () => {
      const state = latest.current;
      if (!state.open || !state.token) return false;
      setDismissedAt(state.token.from);
      return true;
    };
  });

  useLayoutEffect(() => {
    // useEditor can hand over an editor it already destroyed while React held the commit back; a new one follows.
    if (editor.isDestroyed) return;
    const dom = editor.view.dom;
    dom.setAttribute("aria-expanded", String(open));
    if (open) dom.setAttribute("aria-activedescendant", `${listboxId}-${highlighted}`);
    else dom.removeAttribute("aria-activedescendant");
    if (invalid) dom.setAttribute("aria-invalid", "true");
    else dom.removeAttribute("aria-invalid");
  }, [editor, open, highlighted, listboxId, invalid]);

  useImperativeHandle(
    ref,
    () => ({
      getMarkdown: () => editor.getMarkdown(),
      takeTokens: () => takeTokens(editor, latest.current.projects),
      setContent: (markdown) => {
        editor.commands.setContent(markdown, { contentType: "markdown" });
        editor.commands.focus("end");
      },
      focus: () => editor.commands.focus(),
    }),
    [editor],
  );

  return (
    <div ref={wrapperRef} className="entry-editor relative">
      <EditorContent editor={editor} />
      <Toolbar editor={editor} />

      <AnimatePresence>
        {open && anchor && (
          <motion.ul
            id={listboxId}
            role="listbox"
            aria-label={token?.sigil === "@" ? "Projects" : "Time and tags"}
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.12 }}
            style={{ top: anchor.top, left: anchor.left }}
            className="absolute z-20 max-h-64 w-72 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-lg"
          >
            {suggestions.map((suggestion, index) => (
              <li
                key={suggestion.key}
                id={`${listboxId}-${index}`}
                role="option"
                aria-selected={index === highlighted}
                onMouseDown={(event) => {
                  event.preventDefault();
                  pick(editor.view, suggestion);
                }}
                onMouseEnter={() => setActiveIndex(index)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-sm",
                  index === highlighted && "bg-accent text-accent-foreground",
                )}
              >
                <SuggestionIcon suggestion={suggestion} />
                <span className="truncate">{suggestion.label}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground">{suggestion.hint}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}

function SuggestionIcon({ suggestion }: { suggestion: Suggestion }) {
  switch (suggestion.kind) {
    case "project":
      return <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: suggestion.project.colorHex }} />;
    case "duration":
      return <ClockIcon className="size-3.5 shrink-0 text-muted-foreground" />;
    case "tag":
      return suggestion.tag === "blocker" ? (
        <OctagonAlertIcon className="size-3.5 shrink-0 text-destructive" />
      ) : (
        <StickyNoteIcon className="size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
      );
  }
}

function Toolbar({ editor }: { editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const inList = current.isActive("bulletList") || current.isActive("orderedList");
      return {
        paragraph: !inList && current.isActive("paragraph"),
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        tag: leadingTag(lineText(current.state.selection.$from.parent)),
      };
    },
  });

  return (
    <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 border-t px-2 py-1.5">
      <ToolbarButton
        label="Paragraph"
        active={state.paragraph}
        onClick={() => editor.chain().focus().clearNodes().run()}
      >
        <PilcrowIcon />
      </ToolbarButton>
      <ToolbarButton
        label="Bulleted list (type - and a space)"
        active={state.bulletList}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <ListIcon />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list (type 1. and a space)"
        active={state.orderedList}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrderedIcon />
      </ToolbarButton>
      <span aria-hidden className="mx-1 h-4 w-px bg-border" />
      <ToolbarButton label="Bold (⌘B)" active={state.bold} onClick={() => editor.chain().focus().toggleBold().run()}>
        <BoldIcon />
      </ToolbarButton>
      <ToolbarButton
        label="Italic (⌘I)"
        active={state.italic}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <ItalicIcon />
      </ToolbarButton>
      <span aria-hidden className="mx-1 h-4 w-px bg-border" />
      <ToolbarButton
        label="Mark the line as a blocker (#blocker)"
        active={state.tag === "blocker"}
        onClick={() => toggleLineTag(editor, "blocker")}
        className="data-[active=true]:bg-destructive/10 data-[active=true]:text-destructive"
      >
        <OctagonAlertIcon />
        <span className="text-xs">Blocker</span>
      </ToolbarButton>
      <ToolbarButton
        label="Mark the line as a note (#note)"
        active={state.tag === "note"}
        onClick={() => toggleLineTag(editor, "note")}
        className="data-[active=true]:bg-amber-500/15 data-[active=true]:text-amber-700 dark:data-[active=true]:text-amber-300"
      >
        <StickyNoteIcon />
        <span className="text-xs">Note</span>
      </ToolbarButton>
      <span className="ml-auto hidden items-center gap-1 pr-1 text-[11px] text-muted-foreground sm:flex">
        <HashIcon className="size-3" />
        time · @ project
      </span>
    </div>
  );
}

function ToolbarButton({
  label,
  active,
  onClick,
  className,
  children,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      data-active={active}
      // Keeps the editor's selection, so the button formats what was selected.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn(
        "inline-flex h-7 min-w-7 items-center justify-center gap-1 rounded-md px-1.5 text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring data-[active=true]:bg-muted data-[active=true]:text-foreground [&_svg]:size-3.5",
        className,
      )}
    >
      {children}
    </button>
  );
}
