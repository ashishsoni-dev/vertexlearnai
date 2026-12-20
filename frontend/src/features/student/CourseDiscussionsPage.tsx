import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, BookOpen, MessageCircle } from 'lucide-react';
import { getApiErrorMessage } from '../../services/api/client';
import { courseQueryKeys, getPublicCourse } from '../../services/api/coursesApi';
import { CourseDiscussionBoard } from './CourseDiscussionBoard';
import '../../styles/course-discussions.css';
import '../../styles/student-course-experience-design-v1.css';
import '../../styles/student-visual-contrast-refinement.css';

export function CourseDiscussionsPage() {
  const { courseId = '' } = useParams();
  const { data, error, isPending, isError, refetch } = useQuery({
    queryKey: courseQueryKeys.detail(courseId),
    queryFn: () => getPublicCourse(courseId),
    enabled: Boolean(courseId),
    staleTime: 5 * 60 * 1000,
  });

  if (isPending) {
    return (
      <div className="screen-page student-discussions-page">
        <section className="student-discussions-empty-state" aria-live="polite">
          <BookOpen size={28} />
          <h1>Loading course discussions</h1>
          <p>Preparing the discussion space for this course.</p>
        </section>
      </div>
    );
  }

  if (isError) {
    return (
      <div className="screen-page student-discussions-page">
        <section className="student-discussions-empty-state" role="alert">
          <BookOpen size={28} />
          <h1>Discussions couldn&apos;t load</h1>
          <p>{getApiErrorMessage(error, 'The course details could not be loaded.')}</p>
          <button type="button" onClick={() => void refetch()}>Try again</button>
          <Link to="/student/courses">Back to My Courses</Link>
        </section>
      </div>
    );
  }

  if (!data?.course) {
    return (
      <div className="screen-page student-discussions-page">
        <section className="student-discussions-empty-state">
          <BookOpen size={28} />
          <h1>Course not found</h1>
          <p>This course is not available in the published catalogue.</p>
          <Link to="/student/courses">Back to My Courses</Link>
        </section>
      </div>
    );
  }

  const course = data.course;
  return (
    <div className="screen-page student-discussions-page">
      <header className="student-discussions-hero">
        <Link to={`/student/courses/${encodeURIComponent(course.id)}/learn`}><ArrowLeft size={15} /> Back to course</Link>
        <div className="student-discussions-hero-icon"><MessageCircle size={22} /></div>
        <p>STUDENT COMMUNITY</p>
        <h1>{course.title} discussions</h1>
        <span>Ask questions, share useful examples and learn with other students.</span>
      </header>
      <CourseDiscussionBoard courseId={course.id} courseTitle={course.title} />
    </div>
  );
}
