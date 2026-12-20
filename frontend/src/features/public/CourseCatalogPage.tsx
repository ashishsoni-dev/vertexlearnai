import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  BriefcaseBusiness,
  Check,
  ChevronDown,
  Code2,
  Database,
  GraduationCap,
  Grid2X2,
  Info,
  Layers3,
  List,
  Palette,
  Search,
  SlidersHorizontal,
  Sparkles,
  Star,
  Users,
  X,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';
import { getApiErrorMessage } from '../../services/api/client';
import { courseQueryKeys, getPublicCourses } from '../../services/api/coursesApi';
import {
  buildCourseCatalogParams,
  formatCourseDifficulty,
  formatCourseRating,
  getCourseCategories,
} from './courseCatalogModel';
import type { DifficultyFilter, RatingFilter, SortFilter } from './courseCatalogModel';

const categoryIcons: Record<string, LucideIcon> = {
  development: Code2,
  'web development': Code2,
  'artificial intelligence': BrainCircuit,
  ai: BrainCircuit,
  'data & analytics': Database,
  data: Database,
  design: Palette,
  'business & career': BriefcaseBusiness,
  business: BriefcaseBusiness,
};

function getCourseIcon(category: string | null): LucideIcon {
  return categoryIcons[category?.trim().toLowerCase() ?? ''] ?? Layers3;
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

function formatLearnerCount(value: number) {
  return `${value.toLocaleString()} learner${value === 1 ? '' : 's'}`;
}

type CatalogDropdownProps = {
  label: string;
  value: string;
  options: string[];
  onChange: (value: string) => void;
};

function CatalogDropdown({ label, value, options, onChange }: CatalogDropdownProps) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!isOpen) return;

    function handleOutsideClick(event: PointerEvent) {
      if (!dropdownRef.current?.contains(event.target as Node)) setIsOpen(false);
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    }

    document.addEventListener('pointerdown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isOpen]);

  return (
    <div ref={dropdownRef} className={`catalog-select-wrap catalog-custom-select ${isOpen ? 'is-open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="catalog-custom-select-trigger"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-controls={menuId}
        onClick={() => setIsOpen((current) => !current)}
      >
        <span>{value}</span>
        <ChevronDown size={15} />
      </button>

      {isOpen && (
        <div id={menuId} className="catalog-select-menu" role="menu">
          {options.map((option) => (
            <button
              key={option}
              type="button"
              role="menuitemradio"
              aria-checked={value === option}
              className={`catalog-select-option ${value === option ? 'selected' : ''}`}
              onClick={() => {
                onChange(option);
                setIsOpen(false);
                triggerRef.current?.focus();
              }}
            >
              <span>{option}</span>
              {value === option && <Check size={15} />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function CourseCatalogPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState(searchParams.get('category') ?? 'All Courses');
  const [selectedDifficulty, setSelectedDifficulty] = useState('All Levels');
  const [selectedRating, setSelectedRating] = useState('All Ratings');
  const [sortBy, setSortBy] = useState('Newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const categoryFromUrl = searchParams.get('category');
    if (categoryFromUrl !== null && categoryFromUrl !== selectedCategory) {
      setSelectedCategory(categoryFromUrl);
      setPage(1);
    }
    if (categoryFromUrl === null && selectedCategory !== 'All Courses') {
      setSelectedCategory('All Courses');
      setPage(1);
    }
  }, [searchParams, selectedCategory]);

  const catalogParams = useMemo(() => buildCourseCatalogParams({
    search: debouncedSearch,
    category: selectedCategory,
    difficulty: selectedDifficulty as DifficultyFilter,
    rating: selectedRating as RatingFilter,
    sort: sortBy as SortFilter,
    page,
    limit: 12,
  }), [debouncedSearch, selectedCategory, selectedDifficulty, selectedRating, sortBy, page]);

  const catalogQuery = useQuery({
    queryKey: courseQueryKeys.catalog(catalogParams),
    queryFn: () => getPublicCourses(catalogParams),
    staleTime: 5 * 60 * 1000,
    placeholderData: (previous) => previous,
  });

  const categoriesQuery = useQuery({
    queryKey: courseQueryKeys.categories(),
    queryFn: () => getPublicCourses({ page: 1, limit: 50, sort: 'title_asc' }),
    staleTime: 5 * 60 * 1000,
  });

  const courses = catalogQuery.data?.courses ?? [];
  const pagination = catalogQuery.data?.pagination;
  const availableCategories = getCourseCategories(categoriesQuery.data?.courses ?? []);
  const categoryOptions = ['All Courses', ...availableCategories];
  if (selectedCategory !== 'All Courses' && !categoryOptions.includes(selectedCategory)) {
    categoryOptions.push(selectedCategory);
  }
  const hasActiveFilters = Boolean(
    debouncedSearch || selectedCategory !== 'All Courses' || selectedDifficulty !== 'All Levels' ||
    selectedRating !== 'All Ratings' || sortBy !== 'Newest',
  );
  const apiErrorMessage = catalogQuery.isError
    ? getApiErrorMessage(catalogQuery.error, 'The course catalogue is temporarily unavailable.')
    : '';

  function chooseCategory(category: string) {
    setSelectedCategory(category);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (category === 'All Courses') nextParams.delete('category');
    else nextParams.set('category', category);
    setSearchParams(nextParams, { replace: true });
  }

  function clearFilters() {
    setSearchTerm('');
    setDebouncedSearch('');
    setSelectedCategory('All Courses');
    setSelectedDifficulty('All Levels');
    setSelectedRating('All Ratings');
    setSortBy('Newest');
    setPage(1);
    setSearchParams({}, { replace: true });
  }

  const isPending = catalogQuery.isPending || catalogQuery.isPlaceholderData;
  const totalPages = pagination?.total_pages ?? 0;
  const firstResult = pagination && pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0;
  const lastResult = pagination ? Math.min(pagination.page * pagination.limit, pagination.total) : 0;

  return (
    <div className="catalog-page">
      <div className="catalog-shell">
        <section className="catalog-hero" aria-labelledby="catalog-title">
          <div className="catalog-hero-copy">
            <div className="catalog-breadcrumb">
              <span>VertexLearn AI</span><span>/</span><strong>Explore courses</strong>
            </div>
            <p className="catalog-eyebrow"><Sparkles size={14} /> BUILD YOUR NEXT SKILL</p>
            <h1 id="catalog-title">Explore <span>Courses</span></h1>
            <p className="catalog-hero-description">
              Discover approved courses, review their curriculum and find a learning path that matches your goals.
            </p>
            <div className="catalog-hero-points">
              <span><BookOpen size={16} /> Structured learning</span>
              <span><BrainCircuit size={16} /> Course-aware AI support</span>
              <span><GraduationCap size={17} /> Student learning progress</span>
            </div>
          </div>

          <div className="catalog-hero-art" aria-hidden="true">
            <div className="catalog-art-orbit catalog-art-orbit-one" />
            <div className="catalog-art-orbit catalog-art-orbit-two" />
            <div className="catalog-art-screen">
              <div className="catalog-screen-top"><span>V</span><i /><b /></div>
              <div className="catalog-screen-main">
                <div className="catalog-screen-sidebar"><i /><i /><i /><i /></div>
                <div className="catalog-screen-content">
                  <div className="catalog-screen-heading" />
                  <div className="catalog-screen-video"><span><ArrowRight size={22} /></span></div>
                  <i className="catalog-screen-progress" />
                  <i className="catalog-screen-progress short" />
                </div>
              </div>
              <div className="catalog-screen-base" />
            </div>
            <div className="catalog-companion-wrap">
              <LearningCompanion size={104} animated className="catalog-learning-companion" />
            </div>
            <div className="catalog-art-float"><BrainCircuit size={19} /><span>Learn with AI</span></div>
          </div>
        </section>

        <section className="catalog-controls" aria-label="Search and filter courses">
          <label className="catalog-search">
            <Search size={19} aria-hidden="true" />
            <input
              type="search"
              value={searchTerm}
              maxLength={120}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search courses or topics..."
              aria-label="Search courses or topics"
            />
            {searchTerm && (
              <button type="button" className="catalog-search-clear" onClick={() => setSearchTerm('')} aria-label="Clear search">
                <X size={16} />
              </button>
            )}
          </label>

          <CatalogDropdown
            label="Difficulty level"
            value={selectedDifficulty}
            options={['All Levels', 'Beginner', 'Intermediate', 'Advanced']}
            onChange={(value) => { setSelectedDifficulty(value as DifficultyFilter); setPage(1); }}
          />

          <div className="catalog-rating-wrap">
            <CatalogDropdown
              label="Course rating"
              value={selectedRating}
              options={['All Ratings', '4.5+ stars', '4.0+ stars', '3.0+ stars', 'Unrated']}
              onChange={(value) => { setSelectedRating(value as RatingFilter); setPage(1); }}
            />
          </div>

          <div className="catalog-sort-wrap">
            <CatalogDropdown
              label="Sort courses"
              value={sortBy}
              options={['Newest', 'Title A–Z', 'Title Z–A']}
              onChange={(value) => { setSortBy(value as SortFilter); setPage(1); }}
            />
          </div>

          <div className="catalog-view-switch" aria-label="Course display mode">
            <button
              type="button"
              className={viewMode === 'grid' ? 'active' : ''}
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              aria-pressed={viewMode === 'grid'}
            >
              <Grid2X2 size={18} />
            </button>
            <button
              type="button"
              className={viewMode === 'list' ? 'active' : ''}
              onClick={() => setViewMode('list')}
              aria-label="List view"
              aria-pressed={viewMode === 'list'}
            >
              <List size={19} />
            </button>
          </div>
        </section>

        <section className="catalog-category-section" aria-label="Course categories">
          <div className="catalog-category-row">
            {categoryOptions.map((category) => {
              const Icon = categoryIcons[category.toLowerCase()] ?? Layers3;
              const isActive = selectedCategory === category;
              return (
                <button
                  type="button"
                  key={category}
                  className={`catalog-category-chip ${isActive ? 'active' : ''}`}
                  onClick={() => chooseCategory(category)}
                  aria-pressed={isActive}
                >
                  <Icon size={17} />
                  {category}
                  {isActive && <Check size={14} />}
                </button>
              );
            })}
          </div>
        </section>

        <section className="catalog-results" aria-live="polite">
          <div className="catalog-results-heading">
            <div>
              <p className="catalog-results-eyebrow"><SlidersHorizontal size={13} /> COURSE LIBRARY</p>
              <h2>{selectedCategory === 'All Courses' ? 'Explore all courses' : selectedCategory}</h2>
              <p className="catalog-result-count">
                {isPending ? 'Loading courses...' : `${pagination?.total ?? 0} ${pagination?.total === 1 ? 'course' : 'courses'} found`}
              </p>
            </div>
            {hasActiveFilters && (
              <button type="button" className="catalog-clear-filters" onClick={clearFilters}>
                <X size={15} /> Clear filters
              </button>
            )}
          </div>

          <div className="catalog-rating-note" role="note">
            <Info size={15} />
            <span>Ratings are calculated from ratings submitted by enrolled Students. Courses without ratings can be filtered separately.</span>
          </div>

          {isPending && (
            <div className={`catalog-course-grid ${viewMode === 'list' ? 'is-list' : ''}`}>
              {Array.from({ length: 4 }).map((_, index) => <div className="catalog-course-skeleton" key={index} />)}
            </div>
          )}

          {catalogQuery.isError && (
            <div className="catalog-empty-state">
              <span className="catalog-empty-icon"><Info size={25} /></span>
              <h3>Courses couldn't be loaded</h3>
              <p>{apiErrorMessage}</p>
              <button type="button" className="catalog-reset-button" onClick={() => void catalogQuery.refetch()}>Try again</button>
            </div>
          )}

          {!isPending && !catalogQuery.isError && courses.length > 0 && (
            <div className={`catalog-course-grid ${viewMode === 'list' ? 'is-list' : ''}`}>
              {courses.map((course, index) => {
                const Icon = getCourseIcon(course.category);
                const isFree = course.pricing_tier === 'free';
                const difficulty = formatCourseDifficulty(course.difficulty);
                const category = course.category?.trim() || 'Uncategorized';
                return (
                  <Link
                    to={`/courses/${course.id}`}
                    className="catalog-course-card"
                    key={course.id}
                    style={{ animationDelay: `${index * 65}ms` }}
                  >
                    <div className={`catalog-course-art catalog-course-art-${(index % 4) + 1}`}>
                      <span className="catalog-course-category">{category}</span>
                      <span className="catalog-course-art-icon"><Icon size={55} strokeWidth={1.7} /></span>
                      <span className="catalog-course-art-orbit" />
                    </div>
                    <div className="catalog-course-content">
                      <div className="catalog-course-topline">
                        <span className={`catalog-level catalog-level-${course.difficulty ?? 'unspecified'}`}>{difficulty}</span>
                        <span className={`catalog-pricing ${isFree ? 'is-free' : 'is-limited'}`}>
                          {isFree ? 'Free course' : 'Paid · enrollment unavailable'}
                        </span>
                      </div>
                      <h3>{course.title}</h3>
                      <p className="catalog-course-description">
                        {course.description?.trim() || 'The instructor has not added a course description yet.'}
                      </p>
                      <div className="catalog-course-facts">
                        <span><Star size={15} /> {formatCourseRating(course.rating, course.rating_count)}</span>
                        <span><Users size={15} /> {formatLearnerCount(course.learner_count)}</span>
                      </div>
                      <div className="catalog-course-footer">
                        <span className="catalog-instructor">
                          <i>{getInstructorInitials(course.instructor_name)}</i>
                          {course.instructor_name}
                        </span>
                        <span className="catalog-view-link">View details <ArrowRight size={15} /></span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}

          {!isPending && !catalogQuery.isError && courses.length === 0 && (
            <div className="catalog-empty-state">
              <span className="catalog-empty-icon"><Search size={25} /></span>
              <h3>No approved courses found</h3>
              <p>Try another search or remove one of your filters.</p>
              <button type="button" className="catalog-reset-button" onClick={clearFilters}>Clear all filters</button>
            </div>
          )}

          {!isPending && !catalogQuery.isError && pagination && pagination.total_pages > 1 && (
            <div className="catalog-pagination" aria-label="Course catalogue pages">
              <span>Showing {firstResult}–{lastResult} of {pagination.total}</span>
              <div>
                <button type="button" className="catalog-reset-button" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>Previous</button>
                <span>Page {pagination.page} of {totalPages}</span>
                <button type="button" className="catalog-reset-button" disabled={page >= totalPages} onClick={() => setPage((current) => Math.min(totalPages, current + 1))}>Next</button>
              </div>
            </div>
          )}

          <p className="catalog-demo-note">Only approved courses published by Instructors are displayed here. Course content is provided by each course owner.</p>
        </section>
      </div>
    </div>
  );
}
