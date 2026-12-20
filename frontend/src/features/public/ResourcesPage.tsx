import {
  ArrowRight,
  Award,
  BookOpen,
  BrainCircuit,
  ClipboardCheck,
  FileText,
  NotebookPen,
  PlayCircle,
  Sparkles,
} from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';

const learningResources = [
  {
    icon: PlayCircle,
    label: 'COURSE MATERIALS',
    title: 'Lessons and learning materials',
    description: 'Explore organised courses with lessons and supporting video, PDF and slide materials arranged around each module.',
    detail: 'Courses · Modules · Lesson resources',
    action: 'Browse courses',
    href: '/courses',
  },
  {
    icon: BrainCircuit,
    label: 'AI LEARNING SUPPORT',
    title: 'Get help while you learn',
    description: 'Use the course-focused AI Tutor experience to ask questions, explore explanations and review learning concepts.',
    detail: 'AI Tutor · Explanations · Study support',
    action: 'Preview AI Tutor',
    href: '/student/ai-tutor',
  },
  {
    icon: NotebookPen,
    label: 'PERSONAL REVISION',
    title: 'Keep your notes and bookmarks',
    description: 'Save lesson notes and bookmarks so useful ideas and important moments are easier to revisit.',
    detail: 'Timestamped notes · Bookmarks',
    action: 'Open Learning Center',
    href: '/student/learning-center',
  },
  {
    icon: ClipboardCheck,
    label: 'PRACTICE AND ASSESSMENT',
    title: 'Turn learning into practice',
    description: 'Reinforce understanding through assignments, quizzes, feedback and assessment results.',
    detail: 'Assignments · Quizzes · Feedback',
    action: 'Preview assignments',
    href: '/student/assignments',
  },
  {
    icon: Award,
    label: 'LEARNING MILESTONES',
    title: 'Keep track of your progress',
    description: 'Review learning progress, course completion, certificates and milestone badges in the student workspace.',
    detail: 'Progress · Certificates · Badges',
    action: 'View Learning Center',
    href: '/student/learning-center',
  },
];

export function ResourcesPage() {
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="public-discovery-page resources-page">
      <section className="public-discovery-hero page-container" aria-labelledby="resources-title">
        <div className="public-discovery-hero-copy">
          <p className="public-discovery-eyebrow"><Sparkles size={16} aria-hidden="true" /> LEARNING RESOURCES</p>
          <h1 id="resources-title">The right support, <span>right alongside your learning.</span></h1>
          <p>
            Find the learning tools that help you move from watching a lesson to understanding, practising and revisiting what matters.
          </p>
          <div className="public-discovery-actions">
            <Link to="/courses" className="button button-primary">Explore courses <ArrowRight size={17} /></Link>
            <Link to="/student/learning-center" className="button button-secondary">Preview Student Learning Center</Link>
          </div>
        </div>
        <div className="resources-hero-stack" aria-label="Learning resources preview">
          <div className="resources-hero-item resources-hero-item-one"><span><BookOpen size={18} /></span><div><strong>Course lessons</strong><small>Learn step by step</small></div><PlayCircle size={18} /></div>
          <div className="resources-hero-item resources-hero-item-two"><span><BrainCircuit size={18} /></span><div><strong>AI learning support</strong><small>Explore course concepts</small></div><Sparkles size={18} /></div>
          <div className="resources-hero-item resources-hero-item-three"><span><FileText size={18} /></span><div><strong>Notes and revision</strong><small>Keep useful ideas close</small></div><NotebookPen size={18} /></div>
        </div>
      </section>

      <section className="public-discovery-section page-container" aria-labelledby="resources-tools-title">
        <div className="public-discovery-section-heading">
          <div>
            <p className="public-discovery-eyebrow">INSIDE THE LEARNING EXPERIENCE</p>
            <h2 id="resources-tools-title">Tools for every <span>part of the journey.</span></h2>
          </div>
          <p>These resources connect to the course catalogue and the learning tools represented in the Student workspace.</p>
        </div>

        <div className="resource-card-grid">
          {learningResources.map(({ icon: Icon, label, title, description, detail, action, href }, index) => (
            <article className={`resource-card resource-card-${index + 1}`} key={title}>
              <div className="resource-card-top"><span className="resource-card-icon"><Icon size={22} aria-hidden="true" /></span><span>{label}</span></div>
              <h3>{title}</h3>
              <p>{description}</p>
              <div className="resource-card-detail">{detail}</div>
              <Link to={href} className="resource-card-link">{action} <ArrowRight size={15} /></Link>
            </article>
          ))}
        </div>
      </section>

      <section className="public-discovery-bottom page-container">
        <div>
          <p className="public-discovery-eyebrow">A CONNECTED LEARNING SPACE</p>
          <h2>Start with a course. Keep your <span>learning connected.</span></h2>
          <p>Explore a course, then open the Student workspace to preview the tools that support your learning.</p>
        </div>
        <Link to="/courses" className="button button-primary">Browse the catalogue <ArrowRight size={17} /></Link>
      </section>
      <p className="resources-demo-note page-container">
        Student workspace links open the local demo preview. You may be asked to switch your demo role to Student.
      </p>
    </div>
  );
}
