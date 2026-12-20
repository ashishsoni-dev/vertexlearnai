import { Outlet } from 'react-router-dom';
import { PublicHeader } from '../components/layout/PublicHeader';
import { BrandMark } from '../components/shared/BrandMark';

export function PublicLayout() {
  return (
    <div className="public-layout">
      <PublicHeader />
      <main className="public-main"><Outlet /></main>
      <footer className="public-footer">
        <BrandMark />
        <span>Learning should feel possible, at every stage.</span>
        <small>© {new Date().getFullYear()} VertexLearn AI · Learning platform</small>
      </footer>
    </div>
  );
}
