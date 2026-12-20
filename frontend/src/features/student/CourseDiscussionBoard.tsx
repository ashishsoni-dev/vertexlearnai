import { useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, MessageCircle, MessageSquare, Send, ShieldCheck, X, ChevronDown, ChevronRight, LoaderCircle, RefreshCw } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  createCourseDiscussionReply,
  createCourseDiscussionThread,
  getCourseDiscussionThread,
  getCourseDiscussionThreads,
  reportCourseDiscussionPost,
  studentDiscussionQueryKeys,
  type DiscussionThreadSummary,
} from '../../services/api/studentDiscussionsApi';
import { buildDiscussionPostTree, formatDiscussionDate, type DiscussionPostNode } from './studentDiscussionsModel';

type ReportTarget = {
  postId: string;
  threadId: string;
  author: string;
  content: string;
};

const reportReasons = [
  'Spam or unrelated promotion',
  'Harassment or disrespect',
  'Off-topic content',
  'Misinformation',
  'Other',
];

function initials(name: string) {
  return name.split(/[\s·]+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || '?';
}

function PostTreeItem({
  post,
  onReply,
  onReport,
  replyingTo,
  replyDraft,
  onDraftChange,
  onCancelReply,
  onSubmitReply,
  isReplyPending,
}: {
  post: DiscussionPostNode;
  onReply: (post: DiscussionPostNode) => void;
  onReport: (post: DiscussionPostNode) => void;
  replyingTo: string | null;
  replyDraft: string;
  onDraftChange: (value: string) => void;
  onCancelReply: () => void;
  onSubmitReply: (event: FormEvent<HTMLFormElement>, parentPostId: string) => void;
  isReplyPending: boolean;
}) {
  const isReplyOpen = replyingTo === post.id;
  return (
    <div className={post.parent_post_id ? 'course-discussion-reply' : 'course-discussion-root-post'}>
      <div className={post.parent_post_id ? 'course-discussion-reply-avatar' : 'course-discussion-author-avatar'} aria-hidden="true">{initials(post.author.full_name)}</div>
      <div className={post.parent_post_id ? 'course-discussion-reply-main' : 'course-discussion-thread-main'}>
        <div className="course-discussion-thread-meta">
          <strong>{post.author.full_name}</strong>
          <span>{formatDiscussionDate(post.created_at)}</span>
        </div>
        <p className="course-discussion-thread-message">{post.content}</p>
        {post.is_hidden ? <small className="course-discussion-hidden-note">Hidden by a course moderator.</small> : (
          <div className="course-discussion-thread-actions">
            <button type="button" onClick={() => onReply(post)} aria-expanded={isReplyOpen}><MessageCircle size={14} /> Reply</button>
            <button type="button" className="course-discussion-report-action" onClick={() => onReport(post)}><Flag size={13} /> Report</button>
          </div>
        )}
        {isReplyOpen ? (
          <form className="course-discussion-reply-form" onSubmit={(event) => onSubmitReply(event, post.id)}>
            <label htmlFor={`reply-${post.id}`}>Your reply</label>
            <textarea id={`reply-${post.id}`} rows={2} value={replyDraft} onChange={(event) => onDraftChange(event.target.value)} maxLength={10_000} placeholder="Write a helpful reply..." autoFocus required />
            <div>
              <button type="button" className="course-discussion-cancel-button" onClick={onCancelReply}>Cancel</button>
              <button type="submit" disabled={!replyDraft.trim() || isReplyPending}>{isReplyPending ? <LoaderCircle size={14} /> : <Send size={14} />} Send reply</button>
            </div>
          </form>
        ) : null}
        {post.replies.length > 0 ? (
          <div className="course-discussion-replies" aria-label="Replies">
            {post.replies.map((reply) => (
              <PostTreeItem
                key={reply.id}
                post={reply}
                onReply={onReply}
                onReport={onReport}
                replyingTo={replyingTo}
                replyDraft={replyDraft}
                onDraftChange={onDraftChange}
                onCancelReply={onCancelReply}
                onSubmitReply={onSubmitReply}
                isReplyPending={isReplyPending}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function DiscussionThreadItem({ courseId, thread }: { courseId: string; thread: DiscussionThreadSummary }) {
  const queryClient = useQueryClient();
  const [expanded, setExpanded] = useState(false);
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [reportTarget, setReportTarget] = useState<ReportTarget | null>(null);
  const [reportReason, setReportReason] = useState(reportReasons[0]);
  const [reportedPostIds, setReportedPostIds] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');

  const detailQuery = useInfiniteQuery({
    queryKey: studentDiscussionQueryKeys.thread(courseId, thread.id),
    queryFn: ({ pageParam }) => getCourseDiscussionThread(courseId, thread.id, pageParam, 100),
    initialPageParam: 1,
    getNextPageParam: (lastPage) => lastPage.pagination.page < lastPage.pagination.total_pages
      ? lastPage.pagination.page + 1
      : undefined,
    enabled: expanded,
    staleTime: 15_000,
  });

  const replyMutation = useMutation({
    mutationFn: ({ content, parentPostId }: { content: string; parentPostId: string }) => createCourseDiscussionReply(
      courseId,
      thread.id,
      { content, parent_post_id: parentPostId },
    ),
    onSuccess: async () => {
      setReplyDraft('');
      setReplyingTo(null);
      setFeedback('Your reply was posted.');
      await queryClient.invalidateQueries({ queryKey: studentDiscussionQueryKeys.thread(courseId, thread.id) });
      await queryClient.invalidateQueries({ queryKey: studentDiscussionQueryKeys.threads(courseId) });
    },
  });

  const reportMutation = useMutation({
    mutationFn: ({ postId, reason }: { postId: string; reason: string }) => reportCourseDiscussionPost(courseId, thread.id, postId, reason),
    onSuccess: async (_result, variables) => {
      setReportedPostIds((current) => [...new Set([...current, variables.postId])]);
      setReportTarget(null);
      setReportReason(reportReasons[0]);
      setFeedback('Report submitted to the moderation team.');
    },
  });

  const posts = useMemo(() => detailQuery.data?.pages.flatMap((page) => page.posts) ?? [], [detailQuery.data]);
  const postTree = useMemo(() => buildDiscussionPostTree(posts), [posts]);
  const rootPost = postTree.find((post) => post.parent_post_id === null) ?? postTree[0];

  function submitReply(event: FormEvent<HTMLFormElement>, parentPostId: string) {
    event.preventDefault();
    const content = replyDraft.trim();
    if (!content) return;
    replyMutation.mutate({ content, parentPostId });
  }

  function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reportTarget || !reportReason.trim()) return;
    reportMutation.mutate({ postId: reportTarget.postId, reason: reportReason });
  }

  function openReport(post: DiscussionPostNode) {
    setReportTarget({ postId: post.id, threadId: thread.id, author: post.author.full_name, content: post.content });
    setReportReason(reportReasons[0]);
  }

  return (
    <article className="course-discussion-thread" key={thread.id}>
      <div className="course-discussion-author-avatar" aria-hidden="true">{initials(thread.created_by.full_name)}</div>
      <div className="course-discussion-thread-main">
        <div className="course-discussion-thread-meta"><strong>{thread.created_by.full_name}</strong><span>{formatDiscussionDate(thread.created_at)}</span></div>
        <h3>{thread.title}</h3>
        <div className="course-discussion-thread-actions">
          <button type="button" onClick={() => setExpanded((current) => !current)} aria-expanded={expanded}>
            {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {expanded ? 'Hide discussion' : `View discussion (${thread.post_count})`}
          </button>
        </div>
        {feedback ? <p className="course-discussion-feedback" role="status"><ShieldCheck size={15} />{feedback}<button type="button" aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={14} /></button></p> : null}
        {expanded ? (
          <div className="course-discussion-thread-detail">
            {detailQuery.isPending ? <p role="status">Loading posts…</p> : null}
            {detailQuery.isError ? <div role="alert"><p>{getApiErrorMessage(detailQuery.error, 'This discussion could not be loaded.')}</p><button type="button" onClick={() => void detailQuery.refetch()}><RefreshCw size={14} /> Try again</button></div> : null}
            {detailQuery.isSuccess && rootPost ? (
              <div className="course-discussion-replies" aria-label="Discussion posts">
                {postTree.map((post) => (
                  <PostTreeItem
                    key={post.id}
                    post={post}
                    onReply={(target) => { setReplyingTo(target.id); setReplyDraft(''); }}
                    onReport={openReport}
                    replyingTo={replyingTo}
                    replyDraft={replyDraft}
                    onDraftChange={setReplyDraft}
                    onCancelReply={() => { setReplyingTo(null); setReplyDraft(''); }}
                    onSubmitReply={submitReply}
                    isReplyPending={replyMutation.isPending}
                  />
                ))}
              </div>
            ) : null}
            {detailQuery.isSuccess && !rootPost ? <p className="course-discussion-empty">No posts are available in this discussion.</p> : null}
            {detailQuery.hasNextPage ? (
              <button type="button" className="course-discussion-load-more" onClick={() => void detailQuery.fetchNextPage()} disabled={detailQuery.isFetchingNextPage}>
                {detailQuery.isFetchingNextPage ? 'Loading…' : 'Load older posts'}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {reportTarget ? (
        <div className="course-discussion-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setReportTarget(null); }}>
          <section className="course-discussion-report-modal" role="dialog" aria-modal="true" aria-labelledby={`discussion-report-title-${thread.id}`}>
            <div className="course-discussion-report-heading"><div><span>COMMUNITY SAFETY</span><h3 id={`discussion-report-title-${thread.id}`}>Report post</h3></div><button type="button" aria-label="Close report dialog" onClick={() => setReportTarget(null)}><X size={18} /></button></div>
            <p>Report content that violates course community expectations. Reporting does not automatically hide the post.</p>
            <form onSubmit={submitReport}>
              <label htmlFor={`discussion-report-reason-${thread.id}`}>Reason for report</label>
              <select id={`discussion-report-reason-${thread.id}`} value={reportReason} onChange={(event) => setReportReason(event.target.value)}>{reportReasons.map((reason) => <option key={reason}>{reason}</option>)}</select>
              {reportMutation.isError ? <p role="alert">{getApiErrorMessage(reportMutation.error, 'The report could not be submitted.')}</p> : null}
              <div className="course-discussion-modal-actions"><button type="button" className="course-discussion-cancel-button" onClick={() => setReportTarget(null)}>Cancel</button><button type="submit" disabled={reportMutation.isPending || reportedPostIds.includes(reportTarget.postId)}>{reportMutation.isPending ? 'Submitting…' : <><Flag size={14} /> Submit report</>}</button></div>
            </form>
          </section>
        </div>
      ) : null}
    </article>
  );
}

export function CourseDiscussionBoard({ courseId, courseTitle, compact = false }: { courseId: string; courseTitle: string; compact?: boolean }) {
  const queryClient = useQueryClient();
  const [threadTitle, setThreadTitle] = useState('');
  const [threadMessage, setThreadMessage] = useState('');
  const [feedback, setFeedback] = useState('');

  const threadsQuery = useQuery({
    queryKey: studentDiscussionQueryKeys.threads(courseId),
    queryFn: () => getCourseDiscussionThreads(courseId, 1, 100),
    enabled: Boolean(courseId),
    staleTime: 15_000,
  });

  const createMutation = useMutation({
    mutationFn: () => createCourseDiscussionThread(courseId, {
      title: threadTitle.trim(),
      content: threadMessage.trim(),
    }),
    onSuccess: async () => {
      setThreadTitle('');
      setThreadMessage('');
      setFeedback('Your discussion was posted.');
      await queryClient.invalidateQueries({ queryKey: studentDiscussionQueryKeys.threads(courseId) });
    },
  });

  function handleCreateThread(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (threadTitle.trim().length < 3 || !threadMessage.trim()) return;
    createMutation.mutate();
  }

  const threads = threadsQuery.data?.threads ?? [];

  return (
    <section className={`course-discussion-board${compact ? ' is-compact' : ''}`} aria-label={`${courseTitle} discussions`}>
      <div className="course-discussion-heading">
        <div>
          <p className="course-discussion-eyebrow">LEARN TOGETHER</p>
          <h2>Course discussions</h2>
          <span>{threadsQuery.isPending ? 'Loading discussions…' : `${threads.length} ${threads.length === 1 ? 'discussion' : 'discussions'} · ${courseTitle}`}</span>
        </div>
        {compact ? <Link to={`/student/courses/${encodeURIComponent(courseId)}/discussions`} className="course-discussion-back-link">Open full discussions</Link> : <Link to={`/student/courses/${encodeURIComponent(courseId)}/learn`} className="course-discussion-back-link">Back to lessons</Link>}
      </div>

      <form className="course-discussion-create" onSubmit={handleCreateThread}>
        <div className="course-discussion-form-title"><MessageSquare size={17} /><strong>Start a discussion</strong></div>
        <label htmlFor={`discussion-title-${courseId}`}>Question or topic</label>
        <input id={`discussion-title-${courseId}`} value={threadTitle} onChange={(event) => setThreadTitle(event.target.value)} minLength={3} maxLength={200} placeholder="Give your discussion a clear title" required />
        <label htmlFor={`discussion-message-${courseId}`}>Details</label>
        <textarea id={`discussion-message-${courseId}`} rows={3} value={threadMessage} onChange={(event) => setThreadMessage(event.target.value)} maxLength={10_000} placeholder="Explain what you are working on or where you need help…" required />
        <div className="course-discussion-create-footer"><small>Keep questions relevant to this course. Be respectful and avoid sharing personal information.</small><button type="submit" disabled={threadTitle.trim().length < 3 || !threadMessage.trim() || createMutation.isPending}>{createMutation.isPending ? <LoaderCircle size={15} /> : <Send size={15} />} Post discussion</button></div>
        {createMutation.isError ? <p role="alert">{getApiErrorMessage(createMutation.error, 'Your discussion could not be posted.')}</p> : null}
      </form>

      {feedback ? <p className="course-discussion-feedback" role="status"><ShieldCheck size={15} />{feedback}<button type="button" aria-label="Dismiss message" onClick={() => setFeedback('')}><X size={14} /></button></p> : null}
      {threadsQuery.isError ? <div role="alert" className="course-discussion-error"><p>{getApiErrorMessage(threadsQuery.error, 'Course discussions could not be loaded.')}</p><button type="button" onClick={() => void threadsQuery.refetch()}><RefreshCw size={14} /> Try again</button></div> : null}

      <div className="course-discussion-thread-list">
        {threads.map((thread) => <DiscussionThreadItem key={thread.id} courseId={courseId} thread={thread} />)}
        {threadsQuery.isSuccess && threads.length === 0 ? <div className="course-discussion-empty"><MessageCircle size={24} /><strong>No discussions yet</strong><span>Start the first course discussion and invite other learners to contribute.</span></div> : null}
      </div>
    </section>
  );
}
