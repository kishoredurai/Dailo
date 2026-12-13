/** A left click without modifiers, i.e. one that navigates in place rather than opening a new tab. */
export function isPlainClick(event: React.MouseEvent) {
  return event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;
}
