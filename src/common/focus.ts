// The terminal page on screen and the document it renders in (Steam's window,
// not SharedJSContext, so hasFocus() is false while a game or another app is in front).
let shown: { id: string; doc: Pick<Document, 'hasFocus'> } | null = null;

export const setShownTerminal = (id: string, doc: Pick<Document, 'hasFocus'>) => {
  shown = { id, doc };
};

// only clears if `id` is still the shown one, so a late unmount can't clear its successor
export const clearShownTerminal = (id: string) => {
  if (shown?.id === id) shown = null;
};

export const isTerminalFocused = (id: string): boolean =>
  shown?.id === id && shown.doc.hasFocus();
