import {
  ArrowRight,
  BookOpen,
  BrainCircuit,
  Check,
  Code2,
  GraduationCap,
  Layers3,
  Play,
  Sparkles,
  ChartNoAxesCombined,
  NotebookPen,
} from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { demoCourses } from '../../fixtures/demoData';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';
import { learningBenefits, learningPaths } from './publicLearningContent';

function LearningVisual() {
  return (
    <div className="landing-visual" aria-label="Illustration of the VertexLearn learning workspace and AI tutor" role="img">
      <div className="visual-aura visual-aura-one" />
      <div className="visual-aura visual-aura-two" />
      <div className="visual-orbit visual-orbit-one" />
      <div className="visual-orbit visual-orbit-two" />

      <div className="visual-float visual-float-play"><Play size={22} fill="currentColor" /></div>
      <div className="visual-float visual-float-code"><Code2 size={25} /></div>
      <div className="visual-float visual-float-layers"><Layers3 size={26} /></div>
      <div className="visual-float visual-float-book"><BookOpen size={25} /></div>

      <div className="learning-device">
        <div className="device-screen">
          <div className="device-topbar">
            <span className="device-mini-brand">V</span>
            <span className="device-top-line" />
            <span className="device-top-dot" />
          </div>
          <div className="device-workspace">
            <aside className="device-sidebar" aria-hidden="true">
              <span className="device-side-active"><BookOpen size={12} /></span>
              <span><ChartNoAxesCombined size={12} /></span>
              <span><NotebookPen size={12} /></span>
              <span><BrainCircuit size={12} /></span>
            </aside>
            <div className="device-content" aria-hidden="true">
              <div className="device-lesson-heading">
                <div>
                  <strong>CONTINUE LEARNING</strong>
                  <span>Module 05 · REST APIs</span>
                </div>
                <b>72%</b>
              </div>

              <div className="device-video-tile">
                <div className="device-video-visual">
                  <span className="device-code-mark">&lt;/&gt;</span>
                  <div className="device-code-lines"><i /><i /><i /><i /></div>
                  <div className="device-api-panel">
                    <span>API RESPONSE</span>
                    <b>200 OK</b>
                    <i /><i /><i />
                  </div>
                </div>
                <span className="device-video-play"><Play size={18} fill="currentColor" /></span>
                <span className="device-video-duration">12:48</span>
                <span className="device-video-shine" />
              </div>

              <div className="device-screen-meta">
                <strong>Building REST APIs</strong>
                <span>LESSON 05 OF 12</span>
              </div>
              <div className="device-screen-progress"><span /></div>
              <div className="device-screen-footer">
                <span>COURSE-AWARE LESSON</span>
                <span>72% COMPLETE</span>
              </div>
            </div>
          </div>
        </div>
        <div className="device-base"><span /></div>
      </div>

      <div className="landing-companion-wrap">
        <LearningCompanion size={160} animated />
      </div>

      <div className="visual-caption"><span className="caption-sparkle"><Sparkles size={13} /></span><span><strong>AI learning support</strong><small>Right beside your lessons</small></span></div>
    </div>
  );
}

export function HomePage() {

  const homePageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const page = homePageRef.current;

    if (!page) return;

    const revealItems = page.querySelectorAll<HTMLElement>(
      '.value-item, .landing-section-heading, .learning-path-card, .learning-benefit-card, .featured-learning-card'
    );

    if (!('IntersectionObserver' in window)) {
      revealItems.forEach((item) => {
        item.classList.add('is-visible');
      });

      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -35px 0px',
      }
    );

    revealItems.forEach((item) => observer.observe(item));

    return () => observer.disconnect();
  }, []);

  const featuredCourses = demoCourses.slice(0, 2);

  return (
    <div className="home-page" ref={homePageRef}>
      <section className="landing-hero page-container">
        <div className="landing-copy">
          <div className="landing-kicker"><Sparkles size={15} fill="currentColor" /> AI-POWERED LEARNING PLATFORM</div>
          <h1>
            Learn, Build &amp;
            <br className="hero-title-break" />
            Grow with <span>AI</span>
          </h1>
          <p className="landing-description">
            A next-generation learning platform with an AI Tutor, guided learning paths,
            hands-on practice and practical skills for what comes next.
          </p>
          <div className="landing-actions">
            <Link to="/register" className="button button-primary landing-primary">
              Get Started <ArrowRight size={18} />
            </Link>
            <Link to="/courses" className="button button-secondary landing-secondary">Explore Courses</Link>
          </div>
          <ul className="landing-promises" aria-label="Learning benefits">
            <li><Check size={15} /> Learn at your pace</li>
            <li><Check size={15} /> AI learning support</li>
            <li><Check size={15} /> Practical activities</li>
          </ul>
        </div>
        <LearningVisual />
      </section >

      <section className="value-strip page-container" aria-label="Platform capabilities">
        <div className="value-item"><span className="value-icon"><BookOpen size={25} /></span><span><strong>Structured</strong><small>Course journeys</small></span></div>
        <div className="value-item"><span className="value-icon"><BrainCircuit size={26} /></span><span><strong>Context-aware</strong><small>AI learning support</small></span></div>
        <div className="value-item"><span className="value-icon"><GraduationCap size={28} /></span><span><strong>Hands-on</strong><small>Practice and assessments</small></span></div>
        <div className="value-item"><span className="value-icon"><ChartNoAxesCombined size={26} /></span><span><strong>Progress-led</strong><small>Learning milestones</small></span></div>
      </section>

      <section
        className="learning-path-section page-container"
        id="learning-paths"
        aria-labelledby="learning-path-heading"
      >
        <div className="landing-section-heading landing-section-heading-centered learning-path-heading">
          <p className="landing-section-kicker">FIND YOUR NEXT STEP</p>
          <h2 id="learning-path-heading">Explore <span>Learning</span> Paths</h2>
          <p>Choose a direction and build skills through guided courses and practice.</p>
        </div>
        <div className="learning-path-grid">
          {learningPaths.map(({ title, detail, icon: Icon, category }, index) => (
            <Link className={`learning-path-card learning-path-card-${index + 1}`} to={`/courses?category=${encodeURIComponent(category)}`} key={title}>
              <span className="learning-path-icon"><Icon size={27} strokeWidth={2.1} /></span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </Link>
          ))}
          <Link className="learning-path-card learning-path-more" to="/courses">
            <span className="learning-path-icon"><ArrowRight size={27} /></span>
            <strong>More Programs</strong>
            <small>Explore all courses <ArrowRight size={13} /></small>
          </Link>
        </div>
      </section>

      <section className="learning-support-section page-container" id="learning-support">
        <div className="landing-section-heading">
          <div><p className="landing-section-kicker">BUILT AROUND YOUR LEARNING</p><h2>One connected space to <span>keep growing.</span></h2></div>
          <p>Everything you need to move from watching a lesson to understanding and applying it.</p>
        </div>
        <div className="learning-benefit-grid">
          {learningBenefits.map(({ icon: Icon, title, text }) => (
            <article className="learning-benefit-card" key={title}>
              <span className="benefit-icon"><Icon size={22} /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="featured-learning-section page-container" id="featured-courses">
        <div className="landing-section-heading">
          <div><p className="landing-section-kicker">START EXPLORING</p><h2>Featured learning paths</h2></div>
          <Link to="/courses" className="landing-text-link">View all courses <ArrowRight size={16} /></Link>
        </div>
        <div className="featured-learning-grid">
          {featuredCourses.map((course, index) => (
            <Link className="featured-learning-card" to={`/courses/${course.id}`} key={course.id}>
              <div className={`featured-learning-art featured-learning-art-${index + 1}`}>
                <span>{course.category}</span>
                {index === 0 ? <Code2 size={38} /> : <Layers3 size={38} />}
              </div>
              <div className="featured-learning-body">
                <div className="featured-learning-meta"><span>{course.difficulty}</span><span>{course.lessons} lessons</span><span>{course.duration}</span></div>
                <h3>{course.title}</h3>
                <p>{course.description}</p>
                <div className="featured-learning-footer"><span>{course.instructor}</span><span>View course <ArrowRight size={14} /></span></div>
              </div>
            </Link>
          ))}
        </div>
        <p className="demo-content-note">Course examples and instructor names are synthetic demo content.</p>
      </section>
    </div >
  );
}
