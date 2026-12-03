export type FeedbackState = 'new' | 'read' | 'resolved' | 'archived';

export type FeedbackItem = { id: string; state: FeedbackState; note: string };

export function createFeedback(seed: FeedbackItem[]) {
  let items = seed.map((item) => ({ ...item }));
  function update(id: string, patch: Partial<FeedbackItem>) {
    items = items.map((item) => (item.id === id ? { ...item, ...patch } : item));
  }
  return {
    list: () => items,
    markRead(id: string) {
      update(id, { state: 'read' });
    },
    resolve(id: string, note: string) {
      update(id, { state: 'resolved', note });
    },
    archive(id: string) {
      update(id, { state: 'archived' });
    },
  };
}
