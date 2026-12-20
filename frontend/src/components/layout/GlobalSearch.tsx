import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, Search, SearchX, X } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { RoleName } from '../../types';
import { getCatalogCourseFixtures } from '../../services/mock/mockApi';
import { instructorDashboardData } from '../../fixtures/instructorDashboardData';
import { useInstructorCourseStore } from '../../store/useInstructorCourseStore';
import { useStudentCourseStore } from '../../store/useStudentCourseStore';
import type { InstructorCourseRecord } from '../../store/useInstructorCourseStore';
import '../../styles/global-search.css';

interface GlobalSearchProps {
  role: RoleName;
}

interface SearchCourse {
  id: string;
  title: string;
  category: string;
  instructor: string;
  difficulty: string;
  status: string;
  owned: boolean;
}

function mapManagedCourse(course: InstructorCourseRecord): SearchCourse {
  return {
    id: course.id,
    title: course.title,
    category: course.category,
    instructor: course.instructorName ?? instructorDashboardData.instructorName,
    difficulty: course.difficulty,
    status: course.approvalStatus,
    owned: true,
  };
}

export function GlobalSearch({ role }: GlobalSearchProps) {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const managedCourses = useInstructorCourseStore((state) => state.courses);
  const enrollments = useStudentCourseStore((state) => state.enrollments);
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);

  const searchableCourses = useMemo<SearchCourse[]>(() => {
    const catalog: SearchCourse[] = getCatalogCourseFixtures().map((course) => ({
      id: course.id,
      title: course.title,
      category: course.category,
      instructor: course.instructor,
      difficulty: course.difficulty,
      status: 'Available',
      owned: false,
    }));
    const catalogIds = new Set(catalog.map((course) => course.id));

    if (role === 'student') {
      const approvedManaged = managedCourses
        .filter((course) => course.status === 'Published' && course.approvalStatus === 'Approved' && !catalogIds.has(course.id))
        .map(mapManagedCourse);
      return [...catalog, ...approvedManaged];
    }

    if (role === 'instructor') {
      return managedCourses.filter((course) => !course.instructorName || course.instructorName === instructorDashboardData.instructorName).map(mapManagedCourse);
    }

    const submittedManaged = managedCourses
      .filter((course) => course.approvalStatus !== 'Not submitted')
      .map(mapManagedCourse);
    return [...submittedManaged, ...catalog];
  }, [managedCourses, role]);

  const results = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (normalized.length < 2) return [];
    return searchableCourses
      .filter((course) => `${course.title} ${course.category} ${course.instructor} ${course.difficulty}`.toLowerCase().includes(normalized))
      .slice(0, 7);
  }, [query, searchableCourses]);

  useEffect(() => {
    if (mobileOpen) inputRef.current?.focus();
  }, [mobileOpen]);

  useEffect(() => {
    function handleOutsideClick(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setMobileOpen(false);
      }
    }

    function handleShortcut(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsOpen(true);
        setMobileOpen(true);
        window.setTimeout(() => inputRef.current?.focus(), 0);
      }
    }

    document.addEventListener('mousedown', handleOutsideClick);
    window.addEventListener('keydown', handleShortcut);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      window.removeEventListener('keydown', handleShortcut);
    };
  }, []);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  function openCourse(course: SearchCourse) {
    let destination: string;
    if (role === 'student') {
      const isEnrolled = enrollments.some((enrollment) => enrollment.courseId === course.id);
      destination = isEnrolled ? `/student/courses/${course.id}/learn` : `/courses/${course.id}`;
    } else if (role === 'instructor' && course.owned) {
      destination = `/instructor/courses/${course.id}/edit`;
    } else if (role === 'admin' && course.owned && course.status !== 'Approved') {
      destination = '/admin/courses/pending';
    } else {
      destination = `/courses/${course.id}`;
    }

    navigate(destination);
    setQuery('');
    setIsOpen(false);
    setMobileOpen(false);
    inputRef.current?.blur();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setIsOpen(false);
      setMobileOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (event.key === 'ArrowDown' && results.length) {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % results.length);
    }
    if (event.key === 'ArrowUp' && results.length) {
      event.preventDefault();
      setActiveIndex((index) => (index - 1 + results.length) % results.length);
    }
    if (event.key === 'Enter' && results[activeIndex]) {
      event.preventDefault();
      openCourse(results[activeIndex]);
    }
  }

  return (
    <div className={`global-search-wrap${mobileOpen ? ' is-mobile-open' : ''}`} ref={rootRef}>
      <button
        type="button"
        className="icon-button global-search-mobile-trigger"
        onClick={() => { setMobileOpen(true); setIsOpen(true); }}
        aria-label="Open course search"
        aria-expanded={mobileOpen}
      >
        <Search size={18} />
      </button>

      <div className="topbar-search global-search-field">
        <Search size={17} aria-hidden="true" />
        <input
          ref={inputRef}
          value={query}
          onChange={(event) => { setQuery(event.target.value); setIsOpen(true); }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search courses, categories, instructors"
          aria-label="Search courses by title, category or instructor"
          aria-autocomplete="list"
          aria-expanded={isOpen}
          aria-controls="global-search-results"
          role="combobox"
        />
        {query ? (
          <button type="button" className="global-search-clear" onClick={() => { setQuery(''); setIsOpen(true); inputRef.current?.focus(); }} aria-label="Clear search">
            <X size={14} />
          </button>
        ) : <kbd>Ctrl K</kbd>}
      </div>

      {isOpen ? (
        <div className="global-search-dropdown" id="global-search-results" role="listbox" aria-label="Course search results">
          {query.trim().length < 2 ? (
            <div className="global-search-hint"><Search size={17} /><span>{query.trim() ? 'Type at least 2 characters to search courses.' : 'Search by course title, category or instructor.'}</span></div>
          ) : results.length ? results.map((course, index) => (
            <button
              type="button"
              className={`global-search-result${activeIndex === index ? ' is-active' : ''}`}
              key={course.id}
              role="option"
              aria-selected={activeIndex === index}
              onMouseEnter={() => setActiveIndex(index)}
              onClick={() => openCourse(course)}
            >
              <span className="global-search-result-icon"><BookOpen size={17} /></span>
              <span className="global-search-result-copy">
                <strong>{course.title}</strong>
                <small>{course.category} · {course.instructor}</small>
              </span>
              <span className="global-search-result-meta">{course.status}</span>
              <ArrowUpRight size={15} className="global-search-result-arrow" />
            </button>
          )) : (
            <div className="global-search-empty"><SearchX size={19} /><strong>No matching courses</strong><span>Try a course title, category or instructor name.</span></div>
          )}
          {results.length > 0 ? <div className="global-search-footer">Use ↑ ↓ to navigate · Enter to open · Esc to close</div> : null}
        </div>
      ) : null}
    </div>
  );
}
