import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  GraduationCap,
  Info,
  Layers3,
  LockKeyhole,
  MessageCircle,
  Palette,
  Play,
  Sparkles,
  Star,
  Target,
  UserRound,
  Video,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import {
  courseQueryKeys,
  enrollInCourse,
  getPublicCourse,
} from '../../services/api/coursesApi';
import {
  formatCourseDifficulty,
  formatCourseRating,
  formatLectureDuration,
  getCourseLessonCount,
  getCourseResourceCount,
  getCourseVideoCount,
} from './courseCatalogModel';
import {
  getMyEnrollments,
  studentDashboardQueryKeys,
} from '../../services/api/studentDashboardApi';
import { useAuthStore } from '../../store/useAuthStore';
import '../../styles/course-details.css';
import '../../styles/course-details-light-refinement.css';

type DetailTab = 'overview' | 'curriculum' | 'instructor' | 'discussion';

function getCourseArtType(category: string | null) {
  const value = category?.toLowerCase() ?? '';
  if (value.includes('artificial') || value.includes('ai')) return 'ai';
  if (value.includes('data') || value.includes('database')) return 'data';
  if (value.includes('design')) return 'design';
  if (value.includes('business') || value.includes('career')) return 'career';
  return 'development';
}

function getCourseIcon(category: string | null): LucideIcon {
  const value = category?.toLowerCase() ?? '';
  if (value.includes('artificial') || value.includes('ai')) return BrainCircuit;
  if (value.includes('data') || value.includes('database')) return Database;
  if (value.includes('design')) return Palette;
  if (value.includes('business') || value.includes('career')) return BriefcaseBusiness;
  if (value.includes('development') || value.includes('engineering')) return Code2;
  return Layers3;
}

function getInstructorInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function CourseDetailsLoading() {
  return (
    <div className="course-detail-state">
      <div className="course-detail-state-card">
        <span className="course-detail-state-icon"><BookOpen size={25} /></span>
        <h1>Loading course details</h1>
        <p>Retrieving the latest published course information.</p>
      </div>
    </div>
  );
}

function CourseNotFound() {
  return (
    <div className="course-detail-state">
      <div className="course-detail-state-card">
        <span className="course-detail-state-icon"><Info size={25} /></span>
        <h1>Course not found</h1>
        <p>This course may not exist or may not have been approved for public viewing.</p>
        <Link to="/courses" className="course-detail-primary-link"><ArrowLeft size={16} /> Back to courses</Link>
      </div>
    </div>
  );
}

export function CourseDetailsPage() {
  const { courseId = '' } = useParams();
  const queryClient = useQueryClient();
  const user = useAuthStore((state) => state.user);
  const authStatus = useAuthStore((state) => state.status);
  const userId = user?.id ?? '';
  const isStudent = Boolean(user?.roles.includes('student') || user?.role === 'student');
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [expandedModule, setExpandedModule] = useState<string | null>(null);

  const courseQuery = useQuery({
    queryKey: courseQueryKeys.detail(courseId),
    queryFn: () => getPublicCourse(courseId),
    enabled: Boolean(courseId),
    staleTime: 5 * 60 * 1000,
  });

  const enrollmentQuery = useQuery({
    queryKey: studentDashboardQueryKeys.enrollments(userId),
    queryFn: getMyEnrollments,
    enabled: Boolean(userId && isStudent),
  });

  const enrollmentMutation = useMutation({
    mutationFn: () => enrollInCourse(courseId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: studentDashboardQueryKeys.enrollments(userId) });
    },
  });

  if (courseQuery.isPending) return <CourseDetailsLoading />;

  if (courseQuery.isError) {
    const notFound = isAxiosError(courseQuery.error) && courseQuery.error.response?.status === 404;
    if (notFound) return <CourseNotFound />;
    return (
      <div className="course-detail-state">
        <div className="course-detail-state-card">
          <span className="course-detail-state-icon"><Info size={25} /></span>
          <h1>Course details couldn't load</h1>
          <p>{getApiErrorMessage(courseQuery.error, 'The course service is temporarily unavailable.')}</p>
          <button type="button" className="course-detail-primary-link" onClick={() => void courseQuery.refetch()}>
            Try again <ArrowRight size={16} />
          </button>
        </div>
      </div>
    );
  }

  const response = courseQuery.data;
  if (!response) return <CourseNotFound />;

  const { course, modules } = response;
  const category = course.category?.trim() || 'Uncategorized';
  const difficulty = formatCourseDifficulty(course.difficulty);
  const CourseIcon = getCourseIcon(course.category);
  const isFree = course.pricing_tier === 'free';
  const lessonCount = getCourseLessonCount(modules);
  const videoCount = getCourseVideoCount(modules);
  const resourceCount = getCourseResourceCount(modules);
  const isEnrolled = enrollmentQuery.data?.enrollments.some((item) => item.course.id === course.id) ?? false;
  const enrollmentError = enrollmentMutation.isError
    ? getApiErrorMessage(enrollmentMutation.error, 'Enrollment could not be completed.')
    : '';
  const enrollmentStatusMessage = enrollmentQuery.isError
    ? getApiErrorMessage(enrollmentQuery.error, 'Your enrollment status could not be checked.')
    : '';

  const tabItems: { id: DetailTab; label: string; icon: LucideIcon }[] = [
    { id: 'overview', label: 'Overview', icon: Layers3 },
    { id: 'curriculum', label: 'Curriculum', icon: BookOpen },
    { id: 'instructor', label: 'Instructor', icon: UserRound },
    { id: 'discussion', label: 'Discussion', icon: MessageCircle },
  ];

  return (
    <div className="course-detail-page">
      <div className="course-detail-shell">
        <nav className="course-detail-breadcrumb" aria-label="Breadcrumb">
          <Link to="/">Home</Link>
          <ChevronRight size={14} />
          <Link to="/courses">Courses</Link>
          <ChevronRight size={14} />
          <span>{category}</span>
          <ChevronRight size={14} />
          <strong>{course.title}</strong>
        </nav>

        <section className="course-detail-hero">
          <div className="course-detail-hero-copy">
            <div className="course-detail-tags">
              <span className="course-detail-category-tag">{category}</span>
              <span className={`course-detail-level-tag level-${course.difficulty ?? 'unspecified'}`}>{difficulty}</span>
              {isFree ? (
                <span className="course-detail-free-tag">Free course</span>
              ) : (
                <span className="course-detail-paid-tag"><LockKeyhole size={12} /> Paid course · enrollment unavailable</span>
              )}
            </div>
            <p className="course-detail-eyebrow"><Sparkles size={14} /> COURSE OVERVIEW</p>
            <h1>{course.title}</h1>
            <p className="course-detail-subtitle">
              {course.description?.trim() || 'The instructor has not added a course description yet.'}
            </p>
            <div className="course-detail-meta">
              <span><UserRound size={17} /> {course.instructor_name}</span>
              <span><GraduationCap size={18} /> {difficulty}</span>
              <span><BookOpen size={17} /> {lessonCount} lessons</span>
              <span><Star size={17} /> {formatCourseRating(course.rating, course.rating_count)}</span>
            </div>
          </div>

          <div className={`course-detail-art course-detail-art-${getCourseArtType(course.category)}`} aria-hidden="true">
            <div className="course-detail-art-orbit orbit-one" />
            <div className="course-detail-art-orbit orbit-two" />
            <div className="course-detail-art-glow" />
            <div className="course-detail-art-window">
              <div className="course-detail-art-top"><span>V</span><i /><b /></div>
              <div className="course-detail-art-body">
                <div className="course-detail-art-sidebar"><i /><i /><i /><i /></div>
                <div className="course-detail-art-content">
                  <i className="line long" />
                  <div className="course-detail-art-video"><span><Play size={25} fill="currentColor" /></span></div>
                  <i className="line medium" />
                  <i className="line short" />
                </div>
              </div>
            </div>
            <div className="course-detail-art-symbol"><CourseIcon size={43} strokeWidth={1.7} /></div>
            <span className="course-detail-art-caption"><Sparkles size={13} /> Course information</span>
          </div>
        </section>

        <div className="course-detail-layout">
          <main className="course-detail-main">
            <div className="course-detail-tabs" role="tablist" aria-label="Course information">
              {tabItems.map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={activeTab === tab.id}
                    className={activeTab === tab.id ? 'active' : ''}
                    onClick={() => setActiveTab(tab.id)}
                  >
                    <Icon size={17} /> <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {activeTab === 'overview' && (
              <section className="course-detail-tab-panel" role="tabpanel">
                <div className="course-detail-section-heading">
                  <p>COURSE OVERVIEW</p>
                  <h2>About this course</h2>
                </div>
                <p className="course-detail-overview-text">
                  {course.description?.trim() || 'No course description has been supplied by the instructor.'}
                </p>

                <div className="course-detail-info-grid">
                  <article className="course-detail-info-card outcomes-card">
                    <h3><Target size={19} /> Course information</h3>
                    <ul className="course-detail-bullet-list">
                      <li>Category: {category}</li>
                      <li>Difficulty: {difficulty}</li>
                      <li>Course status: {course.status}</li>
                    </ul>
                  </article>
                  <article className="course-detail-info-card skills-card">
                    <h3><Users size={19} /> Learner feedback</h3>
                    <div className="course-detail-skills">
                      <span>{formatCourseRating(course.rating, course.rating_count)}</span>
                    </div>
                    <p className="course-detail-card-note">Ratings are based on submitted Student course ratings.</p>
                  </article>
                </div>
              </section>
            )}

            {activeTab === 'curriculum' && (
              <section className="course-detail-tab-panel" role="tabpanel">
                <div className="course-detail-section-heading course-detail-curriculum-heading">
                  <div>
                    <p>LEARNING PLAN</p>
                    <h2>Course curriculum</h2>
                  </div>
                  <span>{modules.length} modules · {lessonCount} lessons</span>
                </div>
                <div className="course-detail-demo-note">
                  <Info size={15} /> This curriculum is retrieved from the course record. Video playback and protected resources are handled separately.
                </div>
                {modules.length === 0 ? (
                  <div className="course-detail-discussion-card">
                    <span><BookOpen size={25} /></span>
                    <div><h3>No curriculum published yet</h3><p>The instructor has not added modules or lessons to this course.</p></div>
                  </div>
                ) : (
                  <div className="course-detail-module-list">
                    {modules.map((module, index) => {
                      const isExpanded = expandedModule === module.id || (expandedModule === null && index === 0);
                      return (
                        <article className={`course-detail-module ${isExpanded ? 'expanded' : ''}`} key={module.id}>
                          <button
                            type="button"
                            className="course-detail-module-trigger"
                            aria-expanded={isExpanded}
                            onClick={() => setExpandedModule(isExpanded ? '' : module.id)}
                          >
                            <span className="course-detail-module-number">{String(index + 1).padStart(2, '0')}</span>
                            <span className="course-detail-module-name">
                              <strong>{module.title}</strong>
                              <small>{module.lectures.length} lesson{module.lectures.length === 1 ? '' : 's'}{module.description?.trim() ? ` · ${module.description.trim()}` : ''}</small>
                            </span>
                            <ChevronDown size={18} />
                          </button>
                          {isExpanded && (
                            <div className="course-detail-lesson-list">
                              {module.lectures.length === 0 ? (
                                <p className="course-detail-card-note">No lessons have been added to this module.</p>
                              ) : module.lectures.map((lecture) => {
                                const lessonPath = `/student/courses/${encodeURIComponent(course.id)}/learn?lesson=${encodeURIComponent(lecture.id)}`;
                                const lessonContent = (
                                  <>
                                    <span className="course-detail-lesson-play"><Play size={12} /></span>
                                    <span>{lecture.title}</span>
                                    <small>{formatLectureDuration(lecture.duration_seconds)}</small>
                                  </>
                                );

                                return isStudent && isEnrolled ? (
                                  <Link
                                    className="course-detail-lesson course-detail-lesson-link"
                                    key={lecture.id}
                                    to={lessonPath}
                                    aria-label={`Start lesson ${lecture.title}`}
                                  >
                                    {lessonContent}
                                    <span className="course-detail-lesson-action">Start lesson <ArrowRight size={13} /></span>
                                  </Link>
                                ) : (
                                  <div className="course-detail-lesson" key={lecture.id}>
                                    {lessonContent}
                                    {isStudent ? <span className="course-detail-lesson-locked">Enroll to start</span> : null}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            )}

            {activeTab === 'instructor' && (
              <section className="course-detail-tab-panel" role="tabpanel">
                <div className="course-detail-section-heading">
                  <p>COURSE OWNER</p>
                  <h2>Instructor</h2>
                </div>
                <article className="course-detail-instructor-profile">
                  <div className="course-detail-instructor-avatar">{getInstructorInitials(course.instructor_name)}</div>
                  <div>
                    <span className="course-detail-sample-label">COURSE INSTRUCTOR</span>
                    <h3>{course.instructor_name}</h3>
                    <p>Additional public instructor biography has not been provided.</p>
                  </div>
                </article>
              </section>
            )}

            {activeTab === 'discussion' && (
              <section className="course-detail-tab-panel" role="tabpanel">
                <div className="course-detail-section-heading">
                  <p>LEARN TOGETHER</p>
                  <h2>Course discussions</h2>
                </div>
                <div className="course-detail-discussion-card">
                  <span><MessageCircle size={25} /></span>
                  <div>
                    <h3>Discussion access is part of the learning workspace</h3>
                    <p>Public course details do not expose private course discussions. Enrolled Students access course learning features from their workspace.</p>
                  </div>
                </div>
              </section>
            )}
          </main>

          <aside className="course-detail-sidebar">
            <section className="course-detail-enroll-card">
              <div className="course-detail-preview course-detail-preview-static" aria-label="Course illustration">
                <span className="course-detail-preview-screen"><CourseIcon size={48} /></span>
                <span className="course-detail-preview-label"><BookOpen size={15} /> Course overview</span>
              </div>
              <div className="course-detail-price-row">
                <strong>{isFree ? 'Free course' : 'Paid course'}</strong>
                <span>{isFree ? 'No payment required' : 'Not available'}</span>
              </div>

              {isEnrolled ? (
                <Link to={`/student/courses/${encodeURIComponent(course.id)}/learn`} className="course-detail-enroll-button is-enrolled"><Play size={17} /> Continue learning <ArrowRight size={18} /></Link>
              ) : !isFree ? (
                <button type="button" className="course-detail-enroll-button is-unavailable" disabled>
                  Paid enrollment unavailable <LockKeyhole size={16} />
                </button>
              ) : isStudent ? (
                <button
                  type="button"
                  className="course-detail-enroll-button"
                  disabled={enrollmentMutation.isPending || enrollmentQuery.isPending || enrollmentQuery.isError}
                  onClick={() => enrollmentMutation.mutate()}
                >
                  {enrollmentMutation.isPending ? 'Enrolling...' : 'Enroll in free course'} <ArrowRight size={18} />
                </button>
              ) : authStatus === 'loading' ? (
                <button type="button" className="course-detail-enroll-button is-unavailable" disabled>Checking account...</button>
              ) : user ? (
                <button type="button" className="course-detail-enroll-button is-unavailable" disabled>Student account required</button>
              ) : (
                <Link to="/login" className="course-detail-enroll-button">Log in as Student to enroll <ArrowRight size={18} /></Link>
              )}

              {enrollmentError && <div className="course-detail-enrollment-message" role="alert"><Info size={15} /><span>{enrollmentError}</span></div>}
              {enrollmentStatusMessage && <div className="course-detail-enrollment-message" role="status"><Info size={15} /><span>{enrollmentStatusMessage}</span></div>}
              {enrollmentQuery.isPending && isStudent && <p className="course-detail-enroll-footnote">Checking your enrollment...</p>}
              {isEnrolled && <p className="course-detail-enroll-footnote">Your enrollment is saved to your account.</p>}
              {!isFree && <p className="course-detail-enroll-footnote">Payment and paid-course enrollment are disabled.</p>}
            </section>

            <section className="course-detail-includes-card">
              <h3>Course contents</h3>
              <ul>
                <li><Layers3 size={17} /> {modules.length} modules</li>
                <li><BookOpen size={17} /> {lessonCount} lessons</li>
                <li><Video size={17} /> {videoCount} lessons with video attached</li>
                <li><GraduationCap size={17} /> {resourceCount} resources attached</li>
                <li><Star size={17} /> {formatCourseRating(course.rating, course.rating_count)}</li>
              </ul>
            </section>

            <section className="course-detail-sidebar-instructor">
              <h3>Instructor</h3>
              <div className="course-detail-sidebar-person">
                <span>{getInstructorInitials(course.instructor_name)}</span>
                <div><strong>{course.instructor_name}</strong><small>Course instructor</small></div>
              </div>
              <p>Public course information supplied by the course record.</p>
              <button type="button" onClick={() => setActiveTab('instructor')}>View instructor <ArrowRight size={14} /></button>
            </section>
          </aside>
        </div>

        <div className="course-detail-bottom-note">
          <Info size={14} /> Course details reflect the latest published course record.
          <Link to="/courses">Browse other courses <ArrowRight size={14} /></Link>
        </div>
      </div>
    </div>
  );
}
