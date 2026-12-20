import type { DiscussionPost } from '../../services/api/studentDiscussionsApi';

export interface DiscussionPostNode extends DiscussionPost {
  replies: DiscussionPostNode[];
}

/** Build a post tree from the server's chronological parent_post_id records. */
export function buildDiscussionPostTree(posts: DiscussionPost[]): DiscussionPostNode[] {
  const nodes = new Map<string, DiscussionPostNode>();
  for (const post of posts) nodes.set(post.id, { ...post, replies: [] });

  const roots: DiscussionPostNode[] = [];
  for (const post of posts) {
    const node = nodes.get(post.id);
    if (!node) continue;
    const parent = post.parent_post_id ? nodes.get(post.parent_post_id) : undefined;
    if (parent && parent.id !== node.id) parent.replies.push(node);
    else roots.push(node);
  }
  return roots;
}

export function formatDiscussionDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function getDiscussionPostCount(posts: DiscussionPost[]): number {
  return posts.length;
}
