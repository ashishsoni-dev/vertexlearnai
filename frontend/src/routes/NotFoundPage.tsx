import { ArrowLeft, Compass } from 'lucide-react';
import { Link } from 'react-router-dom';

export function NotFoundPage() {
  return (
    <main className="not-found-page page-container">
      <span className="not-found-icon"><Compass size={30} /></span>
      <p className="eyebrow">404 · PAGE NOT FOUND</p>
      <h1>This learning path does not exist.</h1>
      <p className="muted-text">The address may be incorrect, or the page may not be part of the current demo.</p>
      <Link to="/" className="button button-primary"><ArrowLeft size={16} /> Return home</Link>
    </main>
  );
}
