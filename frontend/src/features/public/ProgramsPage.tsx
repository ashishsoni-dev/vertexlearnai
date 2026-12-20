import { ArrowRight, Compass, Sparkles } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { learningPaths } from './publicLearningContent';

export function ProgramsPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="public-discovery-page programs-page">
      <section className="public-discovery-hero page-container" aria-labelledby="programs-title">
        <div className="public-discovery-hero-copy">
          <p className="public-discovery-eyebrow"><Compass size={16} aria-hidden="true" /> EXPLORE PROGRAMS</p>
          <h1 id="programs-title">Choose a direction. <span>Build what comes next.</span></h1>
          <p>
            Start with an area that interests you, then explore structured courses and practical learning experiences to build your skills step by step.
          </p>
          <div className="public-discovery-actions">
            <Link to="/courses" className="button button-primary">Browse all courses <ArrowRight size={17} /></Link>
            <Link to="/resources" className="button button-secondary">Explore learning resources</Link>
          </div>
        </div>
        <div className="programs-hero-aside" aria-label="A learning journey built around your goals">
          <span className="programs-hero-aside-icon"><Sparkles size={23} /></span>
          <strong>Start with your interests.</strong>
          <p>Explore a subject, find a course and keep moving through lessons and practice.</p>
          <div className="programs-hero-aside-line"><span /><span /><span /></div>
        </div>
      </section>

      <section className="public-discovery-section page-container" aria-labelledby="program-categories-title">
        <div className="public-discovery-section-heading">
          <div>
            <p className="public-discovery-eyebrow">FIND YOUR LEARNING AREA</p>
            <h2 id="program-categories-title">Explore programs by <span>category.</span></h2>
          </div>
          <p>Each category opens the course catalogue with the matching area selected, so you can compare available learning options.</p>
        </div>

        <div className="program-category-grid">
          {learningPaths.map(({ title, detail, icon: Icon, category }, index) => (
            <Link
              className={`program-category-card program-category-card-${index + 1}`}
              to={`/courses?category=${encodeURIComponent(category)}`}
              key={category}
            >
              <span className="program-category-icon"><Icon size={25} aria-hidden="true" /></span>
              <span className="program-category-number">AREA 0{index + 1}</span>
              <strong>{title}</strong>
              <small>{detail}</small>
              <span className="program-category-link">Explore courses <ArrowRight size={15} /></span>
            </Link>
          ))}
        </div>
      </section>

      <section className="public-discovery-bottom page-container">
        <div>
          <p className="public-discovery-eyebrow">READY TO BEGIN?</p>
          <h2>Your next learning step starts with <span>one course.</span></h2>
          <p>Browse the catalogue to explore course topics, difficulty levels and learning details.</p>
        </div>
        <Link to="/courses" className="button button-primary">Open course catalogue <ArrowRight size={17} /></Link>
      </section>
    </div>
  );
}
