// Reading X API rows. No imports, so `node --test` runs it.

export type XReply = { referenced_tweets?: { type: string; id: string }[] };

// conversation_id search returns the whole thread, replies to replies included. A lead replied to
// the post itself.
export const isDirectReply = (tweet: XReply, postId: string) =>
  Boolean(tweet.referenced_tweets?.some((r) => r.type === "replied_to" && r.id === postId));
