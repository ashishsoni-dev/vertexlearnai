import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Info,
  ListChecks,
  RotateCcw,
  Target,
} from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  assessmentQueryKeys,
  getMyQuizAttempts,
  getStudentQuiz,
  startStudentQuizAttempt,
  submitStudentQuizAttempt,
} from '../../services/api/assessmentsApi';
import type { StudentQuizQuestion, SubmitQuizAttemptResponse } from '../../services/api/assessmentsApi';
import { useAuthStore } from '../../store/useAuthStore';
import {
  buildQuizSubmission,
  isQuizQuestionAnswered,
  type QuizAnswerDrafts,
} from './studentAssessmentsModel';
import '../../styles/assignments-quizzes.css';

function formatPoints(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function getQuestionTypeLabel(question: StudentQuizQuestion): string {
  if (question.question_type === 'mcq') return 'SINGLE CHOICE';
  if (question.question_type === 'multi_select') return 'SELECT ALL THAT APPLY';
  return 'SHORT ANSWER';
}

function getAnswerLabel(question: StudentQuizQuestion, draft?: QuizAnswerDrafts[string]): string {
  if (!draft) return 'Not answered';
  if (question.question_type === 'short_answer') return draft.textAnswer.trim() || 'Not answered';
  const selected = new Set(draft.selectedOptionIds);
  const labels = question.options.filter((option) => selected.has(option.id)).map((option) => option.option_text);
  return labels.length ? labels.join(', ') : 'Not answered';
}

function QuizLoading() {
  return (
    <div className="screen-page quiz-page">
      <div className="assessment-empty-state"><span><ClipboardCheck size={25} /></span><h1>Loading quiz</h1><p>Retrieving the published quiz from your course.</p></div>
    </div>
  );
}

function QuizLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="screen-page quiz-page">
      <div className="assessment-empty-state quiz-not-found" role="alert">
        <span><AlertCircle size={25} /></span><h1>Quiz couldn't load</h1><p>{message}</p>
        <button type="button" className="assessment-primary-button" onClick={onRetry}>Try again <ArrowRight size={15} /></button>
        <Link to="/student/assignments" className="assessment-text-link">Back to assessments</Link>
      </div>
    </div>
  );
}

export function QuizPage() {
  const { quizId = '' } = useParams();
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.user?.id ?? '');
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<QuizAnswerDrafts>({});
  const [currentIndex, setCurrentIndex] = useState(0);
  const [result, setResult] = useState<SubmitQuizAttemptResponse['attempt'] | null>(null);

  const quizQuery = useQuery({
    queryKey: assessmentQueryKeys.quiz(userId, quizId),
    queryFn: () => getStudentQuiz(quizId),
    enabled: Boolean(userId && quizId),
    staleTime: 30_000,
  });
  const attemptsQuery = useQuery({
    queryKey: assessmentQueryKeys.quizAttempts(userId),
    queryFn: getMyQuizAttempts,
    enabled: Boolean(userId),
    staleTime: 15_000,
  });

  const startMutation = useMutation({
    mutationFn: () => startStudentQuizAttempt(quizId),
    onSuccess: async (response) => {
      setAttemptId(response.attempt.id);
      setDrafts({});
      setCurrentIndex(0);
      setResult(null);
      await queryClient.invalidateQueries({ queryKey: assessmentQueryKeys.quizAttempts(userId) });
    },
  });
  const submitMutation = useMutation({
    mutationFn: ({ currentAttemptId, answers }: { currentAttemptId: string; answers: ReturnType<typeof buildQuizSubmission> }) => (
      submitStudentQuizAttempt(currentAttemptId, answers)
    ),
    onSuccess: async (response) => {
      setResult(response.attempt);
      await queryClient.invalidateQueries({ queryKey: assessmentQueryKeys.quizAttempts(userId) });
    },
  });

  useEffect(() => {
    setAttemptId(null);
    setDrafts({});
    setCurrentIndex(0);
    setResult(null);
    startMutation.reset();
    submitMutation.reset();
    // Route parameter changes represent a different quiz; mutation objects are intentionally excluded.
  }, [quizId]);

  const quiz = quizQuery.data?.quiz;
  const questions = quiz?.questions ?? [];
  const previousAttempts = attemptsQuery.data?.attempts.filter((attempt) => attempt.quiz_id === quizId) ?? [];
  const abandonedAttempt = previousAttempts.find((attempt) => attempt.status === 'in_progress');
  const answeredCount = questions.filter((question) => isQuizQuestionAnswered(question, drafts[question.id])).length;
  const totalPoints = questions.reduce((total, question) => total + question.points, 0);
  const resultByQuestion = useMemo(() => {
    const answersByQuestion = new Map<string, NonNullable<typeof result>['answers'][number]>();
    for (const answer of result?.answers ?? []) {
      answersByQuestion.set(answer.question_id, answer);
    }
    return answersByQuestion;
  }, [result]);

  function updateTextAnswer(questionId: string, textAnswer: string) {
    setDrafts((current) => ({
      ...current,
      [questionId]: {
        selectedOptionIds: current[questionId]?.selectedOptionIds ?? [],
        textAnswer,
      },
    }));
  }

  function selectOption(question: StudentQuizQuestion, optionId: string) {
    setDrafts((current) => {
      const selected = current[question.id]?.selectedOptionIds ?? [];
      const nextSelected = question.question_type === 'mcq'
        ? [optionId]
        : selected.includes(optionId)
          ? selected.filter((item) => item !== optionId)
          : [...selected, optionId];
      return {
        ...current,
        [question.id]: { selectedOptionIds: nextSelected, textAnswer: '' },
      };
    });
  }

  function handleSubmit() {
    if (!attemptId || !quiz || submitMutation.isPending || result) return;
    submitMutation.mutate({
      currentAttemptId: attemptId,
      answers: buildQuizSubmission(questions, drafts),
    });
  }

  if (quizQuery.isPending) return <QuizLoading />;
  if (quizQuery.isError || !quiz) {
    return <QuizLoadError
      message={getApiErrorMessage(quizQuery.error, 'This published quiz is unavailable or you are not enrolled in its course.')}
      onRetry={() => void quizQuery.refetch()}
    />;
  }

  if (quiz.questions.length === 0) {
    return (
      <div className="screen-page quiz-page">
        <div className="assessment-empty-state quiz-not-found">
          <span><Info size={25} /></span><h1>No questions available</h1><p>This published quiz currently contains no questions.</p>
          <Link to="/student/assignments" className="assessment-primary-button">Back to assessments <ArrowRight size={15} /></Link>
        </div>
      </div>
    );
  }

  if (result) {
    const hasPendingReview = result.pending_short_answers > 0;
    const scoreLabel = `${formatPoints(result.score_points)} / ${formatPoints(result.total_points)} points`;
    return (
      <div className="screen-page quiz-page">
        <div className="quiz-topline">
          <Link to="/student/assignments" className="assessment-back-link"><ArrowLeft size={16} /> Back to assessments</Link>
          <span className="assessment-demo-label">SERVER-RECORDED RESULT</span>
        </div>
        <section className="quiz-result-shell">
          <div className="quiz-result-hero">
            <span className="quiz-result-success-icon"><CheckCircle2 size={34} /></span>
            <p className="assessment-panel-eyebrow">ATTEMPT {result.status.toUpperCase()}</p>
            <h1>{quiz.title}</h1>
            <p>{quiz.course_title} · {quiz.module_title}</p>
          </div>
          <div className="quiz-result-metrics">
            <article><strong>{scoreLabel}</strong><span>{hasPendingReview ? 'Objective points · provisional' : 'Recorded score'}</span></article>
            <article><strong>{result.answers.filter((answer) => answer.is_correct === true).length}</strong><span>Correct objective answers</span></article>
            <article><strong>{result.pending_short_answers}</strong><span>Short answers awaiting review</span></article>
          </div>
          <div className="quiz-result-status">
            {hasPendingReview ? <Info size={19} /> : <CheckCircle2 size={19} />}
            <div>
              <strong>{hasPendingReview ? 'Written answers await Instructor review' : 'Your result has been recorded'}</strong>
              <p>{hasPendingReview
                ? 'The displayed points include automatically graded objective questions only. The final score may change after written answers are reviewed.'
                : 'All submitted objective responses have been graded by the LMS.'}</p>
            </div>
          </div>
          <div className="quiz-answer-review">
            <h2>Answer review</h2>
            {questions.map((question, index) => {
              const response = resultByQuestion.get(question.id);
              const answerLabel = getAnswerLabel(question, drafts[question.id]);
              const isWritten = question.question_type === 'short_answer';
              const isPending = isWritten && response?.is_correct === null;
              const label = isPending ? 'Awaiting review'
                : answerLabel === 'Not answered' ? 'Not answered'
                  : response?.is_correct === true ? 'Correct' : 'Incorrect';
              const labelClass = isPending ? 'review-pending'
                : label === 'Correct' ? 'review-correct'
                  : label === 'Incorrect' ? 'review-incorrect' : 'review-pending';
              return (
                <article className="quiz-review-item" key={question.id}>
                  <div className="quiz-review-heading"><strong>Question {index + 1}</strong><span className={labelClass}>{label}</span></div>
                  <p>{question.question_text}</p>
                  <small>Your answer: {answerLabel}</small>
                  {response?.points_awarded !== null && response?.points_awarded !== undefined
                    ? <small>{formatPoints(response.points_awarded)} points awarded</small>
                    : null}
                </article>
              );
            })}
          </div>
          <div className="quiz-result-actions">
            <Link to="/student/assignments" className="assessment-primary-button">Return to assessments <ArrowRight size={15} /></Link>
          </div>
        </section>
      </div>
    );
  }

  if (!attemptId) {
    const startError = startMutation.isError
      ? getApiErrorMessage(startMutation.error, 'The quiz attempt could not be started.')
      : '';
    const attemptsError = attemptsQuery.isError
      ? getApiErrorMessage(attemptsQuery.error, 'Previous quiz attempts could not be loaded.')
      : '';
    return (
      <div className="screen-page quiz-page">
        <div className="quiz-topline">
          <Link to="/student/assignments" className="assessment-back-link"><ArrowLeft size={16} /> Back to assessments</Link>
          <span className="assessment-demo-label">PUBLISHED QUIZ</span>
        </div>
        <section className="quiz-start-card">
          <div className="quiz-start-art"><span><ListChecks size={34} /></span><i /><i /><i /></div>
          <p className="assessment-panel-eyebrow">READY WHEN YOU ARE</p>
          <h1>{quiz.title}</h1>
          <p className="quiz-start-description">{quiz.course_title} <span>·</span> {quiz.module_title}</p>
          {quiz.description ? <p className="quiz-start-description">{quiz.description}</p> : null}
          <div className="quiz-start-stats">
            <article><ListChecks size={19} /><strong>{quiz.questions.length}</strong><span>Questions</span></article>
            <article><Target size={19} /><strong>{formatPoints(totalPoints)}</strong><span>Total points</span></article>
            <article><RotateCcw size={19} /><strong>{previousAttempts.length}</strong><span>Previous attempts</span></article>
          </div>
          <div className="quiz-start-notice"><Info size={17} /><p>Objective questions are graded automatically. Short answers are saved for Instructor review. This quiz has no configured time limit or attempt cap in the current LMS contract.</p></div>
          {abandonedAttempt ? <div className="quiz-start-notice"><AlertCircle size={17} /><p>A previous attempt is still marked in progress. Draft answers are not stored by the server until final submission, so that attempt cannot be resumed. Starting a new attempt will leave the earlier record in progress.</p></div> : null}
          {startError ? <p className="assessment-form-error" role="alert">{startError}</p> : null}
          {attemptsError ? <p className="assessment-form-error" role="status">{attemptsError}</p> : null}
          <button type="button" className="assessment-primary-button quiz-start-button" onClick={() => startMutation.mutate()} disabled={startMutation.isPending || attemptsQuery.isPending}>
            {startMutation.isPending ? 'Starting…' : attemptsQuery.isPending ? 'Checking previous attempts…' : 'Start quiz'} <ArrowRight size={17} />
          </button>
        </section>
      </div>
    );
  }

  const currentQuestion = questions[currentIndex];
  if (!currentQuestion) return null;
  const currentAnswer = drafts[currentQuestion.id];
  const isLastQuestion = currentIndex === questions.length - 1;
  const submitError = submitMutation.isError
    ? getApiErrorMessage(submitMutation.error, 'Your answers could not be submitted.')
    : '';

  return (
    <div className="screen-page quiz-page">
      <div className="quiz-topline">
        <Link to="/student/assignments" className="assessment-back-link"><ArrowLeft size={16} /> Exit quiz</Link>
        <span className="assessment-demo-label">LIVE ATTEMPT · {attemptId.slice(0, 8).toUpperCase()}</span>
      </div>

      <div className="quiz-workspace-layout">
        <section className="quiz-question-column">
          <section className="quiz-question-panel">
            <div className="quiz-question-header">
              <div>
                <p className="assessment-panel-eyebrow">{quiz.course_title}</p>
                <h1>{quiz.title}</h1>
                <p>{quiz.module_title}</p>
              </div>
              <div className="quiz-countdown"><ClipboardCheck size={18} /><div><small>ATTEMPT</small><strong>In progress</strong></div></div>
            </div>

            <div className="quiz-question-progress-row"><strong>Question {currentIndex + 1} of {questions.length}</strong><span>{answeredCount} answered · {Math.round((answeredCount / questions.length) * 100)}%</span></div>
            <div className="quiz-question-progress"><span style={{ width: `${(answeredCount / questions.length) * 100}%` }} /></div>

            <div className="quiz-question-body">
              <div className="quiz-question-type">{getQuestionTypeLabel(currentQuestion)} · {formatPoints(currentQuestion.points)} POINTS</div>
              <h2>{currentQuestion.question_text}</h2>

              {currentQuestion.question_type === 'short_answer' ? (
                <label className="quiz-short-answer-label">
                  <span>Your response</span>
                  <textarea
                    rows={5}
                    maxLength={20_000}
                    value={currentAnswer?.textAnswer ?? ''}
                    onChange={(event) => updateTextAnswer(currentQuestion.id, event.target.value)}
                    placeholder="Write your answer…"
                  />
                  <small>This response will be saved for Instructor review, not automatically graded.</small>
                </label>
              ) : (
                <div className="quiz-answer-options">
                  {currentQuestion.options.map((option, index) => {
                    const selected = currentAnswer?.selectedOptionIds.includes(option.id) ?? false;
                    return (
                      <button
                        type="button"
                        key={option.id}
                        className={`quiz-answer-option${selected ? ' is-selected' : ''}`}
                        aria-pressed={selected}
                        onClick={() => selectOption(currentQuestion, option.id)}
                      >
                        <span className={`quiz-option-marker${currentQuestion.question_type === 'multi_select' ? ' is-checkbox' : ''}`}>
                          {selected ? <Check size={14} /> : currentQuestion.question_type === 'mcq' ? String.fromCharCode(65 + index) : null}
                        </span>
                        <span>{option.option_text}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {submitError ? <p className="assessment-form-error" role="alert">{submitError}</p> : null}
            <div className="quiz-question-footer">
              <button type="button" className="assessment-secondary-button" onClick={() => setCurrentIndex((current) => Math.max(0, current - 1))} disabled={currentIndex === 0 || submitMutation.isPending}><ChevronLeft size={16} /> Previous</button>
              <span className="quiz-answered-indicator">{isQuizQuestionAnswered(currentQuestion, currentAnswer) ? <><CheckCircle2 size={14} /> Answer selected</> : 'Not answered yet'}</span>
              {isLastQuestion ? (
                <button type="button" className="assessment-primary-button" onClick={handleSubmit} disabled={submitMutation.isPending}>
                  {submitMutation.isPending ? 'Submitting…' : 'Submit quiz'} <CheckCircle2 size={15} />
                </button>
              ) : (
                <button type="button" className="assessment-primary-button" onClick={() => setCurrentIndex((current) => Math.min(questions.length - 1, current + 1))} disabled={submitMutation.isPending}>Next question <ChevronRight size={16} /></button>
              )}
            </div>
          </section>
          <div className="quiz-bottom-note"><AlertCircle size={15} /><span>Unanswered objective questions receive zero points. Submitted short answers await Instructor review.</span></div>
        </section>

        <aside className="quiz-sidebar-column">
          <section className="assessment-panel quiz-question-map-panel">
            <div className="assessment-panel-heading"><h2>Quiz Progress</h2><span className="quiz-map-count">{answeredCount}/{questions.length}</span></div>
            <div className="quiz-question-map">
              {questions.map((question, index) => {
                const isAnswered = isQuizQuestionAnswered(question, drafts[question.id]);
                return (
                  <button type="button" key={question.id} className={`quiz-map-number${index === currentIndex ? ' is-current' : ''}${isAnswered ? ' is-answered' : ''}`} onClick={() => setCurrentIndex(index)} aria-label={`Go to question ${index + 1}${isAnswered ? ', answered' : ', not answered'}`} disabled={submitMutation.isPending}>
                    {isAnswered && index !== currentIndex ? <Check size={14} /> : index + 1}
                  </button>
                );
              })}
            </div>
            <div className="quiz-map-legend"><span><i className="legend-answered" /> Answered</span><span><i className="legend-current" /> Current</span><span><i className="legend-empty" /> Not answered</span></div>
          </section>

          <section className="assessment-panel quiz-info-panel">
            <h2>Quiz Information</h2>
            <div><ListChecks size={16} /><span>Total questions</span><strong>{questions.length}</strong></div>
            <div><Target size={16} /><span>Total points</span><strong>{formatPoints(totalPoints)}</strong></div>
            <div><RotateCcw size={16} /><span>Previous attempts</span><strong>{previousAttempts.length}</strong></div>
          </section>

          <section className="quiz-short-answer-notice"><Info size={17} /><p>Answers are sent to the server when you submit. Leaving before submission will not save this draft.</p></section>
          <button type="button" className="quiz-submit-side-button" onClick={handleSubmit} disabled={submitMutation.isPending}>
            {submitMutation.isPending ? 'Submitting…' : 'Submit attempt'} <ArrowRight size={15} />
          </button>
        </aside>
      </div>
    </div>
  );
}
