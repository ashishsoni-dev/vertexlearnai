import {
  ArrowRight,
  BookOpen,
  ChartNoAxesCombined,
  Check,
  ClipboardCheck,
  FileUp,
  GraduationCap,
  Layers3,
  Sparkles,
} from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { LearningCompanion } from '../../components/illustrations/LearningCompanion';

const instructorCapabilities = [
  {
    icon: BookOpen,
    label: 'COURSE CREATION',
    title: 'Shape a clear learning journey',
    description:
      'Create courses with the details learners need, then organise the experience around your subject and teaching goals.',
    detail: 'Course details · Categories · Modules',
  },
  {
    icon: FileUp,
    label: 'LEARNING MATERIALS',
    title: 'Bring every lesson together',
    description:
      'Keep video, PDF and slide materials organised within the right modules and lectures.',
    detail: 'Video · PDF · Slides',
  },
  {
    icon: ClipboardCheck,
    label: 'ASSESSMENTS',
    title: 'Check understanding as learners go',
    description:
      'Set assignments with rubrics and deadlines, build quizzes and review AI-generated quiz drafts.',
    detail: 'Assignments · Quizzes · Review',
  },
  {
    icon: ChartNoAxesCombined,
    label: 'LEARNER INSIGHTS',
    title: 'See where learners need support',
    description:
      'Review lecture drop-off, average quiz scores and time-on-task, then keep enrolled learners informed with announcements.',
    detail: 'Learning analytics · Announcements',
  },
];

const teachingSteps = [
  { icon: Layers3, title: 'Build', detail: 'Create a course structure' },
  { icon: FileUp, title: 'Organise', detail: 'Add lesson materials' },
  { icon: ClipboardCheck, title: 'Assess', detail: 'Set assignments and quizzes' },
  { icon: ChartNoAxesCombined, title: 'Improve', detail: 'Review learner progress' },
];

export function InstructorLandingPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="instructor-landing-page">
      <section className="instructor-landing-hero page-container" aria-labelledby="instructor-landing-title">
        <div className="instructor-landing-copy">
          <p className="instructor-landing-kicker">
            <GraduationCap size={17} aria-hidden="true" />
            FOR EDUCATORS AND COURSE CREATORS
          </p>
          <h1 id="instructor-landing-title">
            Turn what you know into <span>learning that moves people forward.</span>
          </h1>
          <p className="instructor-landing-description">
            Create structured courses, bring lesson materials together, assess understanding and see how learners are progressing—all from one teaching workspace.
          </p>

          <div className="instructor-landing-actions">
            <Link to="/instructor/dashboard" className="button button-primary instructor-landing-primary">
              Preview Instructor Workspace <ArrowRight size={18} aria-hidden="true" />
            </Link>
            <Link to="/courses" className="button button-secondary instructor-landing-secondary">
              Browse Courses <BookOpen size={17} aria-hidden="true" />
            </Link>
          </div>

          <p className="instructor-demo-hint">
            <Sparkles size={14} aria-hidden="true" />
            Local demo preview: you may be asked to switch your demo role to Instructor.
          </p>
        </div>

        <div className="instructor-landing-visual" aria-hidden="true">
          <div className="instructor-visual-glow instructor-visual-glow-one" />
          <div className="instructor-visual-glow instructor-visual-glow-two" />
          <div className="instructor-preview-window">
            <div className="instructor-preview-window-topbar">
              <span className="instructor-preview-mark">V</span>
              <div className="instructor-preview-window-title">
                <span>INSTRUCTOR WORKSPACE</span>
                <strong>Teaching overview</strong>
              </div>
              <span className="instructor-preview-status">PREVIEW</span>
            </div>

            <div className="instructor-preview-window-body">
              <div className="instructor-preview-sidebar">
                <span className="is-active"><Layers3 size={15} /></span>
                <span><BookOpen size={15} /></span>
                <span><ClipboardCheck size={15} /></span>
                <span><ChartNoAxesCombined size={15} /></span>
              </div>

              <div className="instructor-preview-content">
                <div className="instructor-preview-welcome">
                  <span>YOUR TEACHING WORKSPACE</span>
                  <strong>Bring your course together.</strong>
                  <small>Plan lessons, prepare materials and support learner progress.</small>
                </div>

                <div className="instructor-preview-task-list">
                  <div className="instructor-preview-task">
                    <span className="instructor-preview-task-icon coral"><Layers3 size={16} /></span>
                    <span><strong>Course structure</strong><small>Details, modules and lectures</small></span>
                    <Check size={16} className="instructor-preview-check" />
                  </div>
                  <div className="instructor-preview-task">
                    <span className="instructor-preview-task-icon violet"><FileUp size={16} /></span>
                    <span><strong>Lesson materials</strong><small>Video, PDFs and slides</small></span>
                    <Check size={16} className="instructor-preview-check" />
                  </div>
                  <div className="instructor-preview-task">
                    <span className="instructor-preview-task-icon gold"><ClipboardCheck size={16} /></span>
                    <span><strong>Assessments</strong><small>Assignments and quizzes</small></span>
                    <ArrowRight size={16} className="instructor-preview-arrow" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="instructor-preview-float instructor-preview-float-materials">
            <span><FileUp size={16} /></span>
            <strong>Learning materials</strong>
          </div>
          <div className="instructor-preview-float instructor-preview-float-insights">
            <span><ChartNoAxesCombined size={16} /></span>
            <strong>Learner insights</strong>
          </div>
          <div className="instructor-preview-companion">
            <LearningCompanion size={136} animated />
          </div>
          <div className="instructor-preview-caption">
            <span><Sparkles size={13} /></span>
            <span><strong>Teach with clarity</strong><small>Keep the learning journey connected</small></span>
          </div>
        </div>
      </section>

      <section className="instructor-capabilities page-container" aria-labelledby="instructor-capabilities-title">
        <div className="instructor-section-heading">
          <p className="instructor-section-kicker">YOUR TEACHING TOOLKIT</p>
          <h2 id="instructor-capabilities-title">Everything you need to <span>guide a course.</span></h2>
          <p>Bring the key parts of teaching together, from planning lessons to understanding learner progress.</p>
        </div>

        <div className="instructor-capability-grid">
          {instructorCapabilities.map(({ icon: Icon, label, title, description, detail }) => (
            <article className="instructor-capability-card" key={title}>
              <div className="instructor-capability-card-top">
                <span className="instructor-capability-icon"><Icon size={22} aria-hidden="true" /></span>
                <span className="instructor-capability-label">{label}</span>
              </div>
              <h3>{title}</h3>
              <p>{description}</p>
              <div className="instructor-capability-detail"><Check size={14} aria-hidden="true" /> {detail}</div>
            </article>
          ))}
        </div>
      </section>

      <section className="instructor-workflow page-container" aria-labelledby="instructor-workflow-title">
        <div className="instructor-workflow-heading">
          <div>
            <p className="instructor-section-kicker">A CONNECTED TEACHING FLOW</p>
            <h2 id="instructor-workflow-title">From course idea to <span>learner progress.</span></h2>
          </div>
          <p>Keep the work moving through a clear sequence, with the tools for each step in one place.</p>
        </div>

        <div className="instructor-workflow-steps">
          {teachingSteps.map(({ icon: Icon, title, detail }, index) => (
            <div className="instructor-workflow-step" key={title}>
              <span className="instructor-workflow-number">0{index + 1}</span>
              <span className="instructor-workflow-icon"><Icon size={20} aria-hidden="true" /></span>
              <strong>{title}</strong>
              <small>{detail}</small>
            </div>
          ))}
        </div>
      </section>

      <section className="instructor-landing-cta page-container" aria-labelledby="instructor-cta-title">
        <div className="instructor-landing-cta-copy">
          <p className="instructor-section-kicker">TAKE A LOOK INSIDE</p>
          <h2 id="instructor-cta-title">See what teaching on <span>VertexLearn AI</span> looks like.</h2>
          <p>Explore the Instructor workspace and its course, assessment and learner-management tools.</p>
        </div>
        <Link to="/instructor/dashboard" className="button button-primary instructor-landing-cta-button">
          Explore Instructor Workspace <ArrowRight size={18} aria-hidden="true" />
        </Link>
      </section>
    </div>
  );
}
