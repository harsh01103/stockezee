import { useState, useEffect, lazy, Suspense } from 'react';
import { Header } from './components/Header';
import { Footer } from './components/Footer';
import { DemoLabPage } from './pages/DemoLabPage';
import { HomePage } from './pages/HomePage';
import { LearnerPage } from './pages/LearnerPage';
import DemoTrading from './pages/DemoTrading';
import DemoCommoditiesTrading from './pages/DemoCommoditiesTrading';
import { AboutPage } from './pages/AboutPage';
import { ContactPage } from './pages/ContactPage';
import { NewsPage } from './pages/NewsPage';
import { TradingSuggestionPage } from './pages/TradingSuggestionPage';

import { EconomicCalendarPage } from './pages/EconomicCalendarPage';
import { LiveNewsPage } from './pages/LiveNewsPage';
import { NewsTicker } from './components/NewsTicker';
import { AuthScreen } from './features/auth/AuthScreen';
import { useAuth } from './context/AuthProvider';
import { AcademyPage } from './pages/AcademyPage';
import { DashboardPage } from './pages/DashboardPage';
import { ReplayPage } from './pages/ReplayPage';
import { ResearchPage } from './pages/ResearchPage';
import { EquityTerminalPage } from './pages/EquityTerminalPage';

const OptionsPage = lazy(() =>
  import('./pages/OptionsPage').then((module) => ({ default: module.OptionsPage }))
);

export type Page = 'home' | 'learner' | 'demo' | 'demo-commodities' | 'options' | 'about' | 'contact' | 'news' | 'calendar' | 'stock-news' | 'login' | 'signup' | 'dashboard' | 'suggestions' | 'replay' | 'research' | 'equity-terminal' | 'demo-lab' | 'academy';

const PAGES: Page[] = ['home', 'learner', 'demo', 'demo-commodities', 'options', 'about', 'contact', 'news', 'calendar', 'stock-news', 'login', 'signup', 'dashboard', 'suggestions', 'replay', 'research', 'equity-terminal', 'demo-lab', 'academy'];

/** Read the page from the URL hash (e.g. `#/demo-lab`). Falls back to the last visited page, then home. */
function pageFromLocation(): Page {
  const hash = window.location.hash;
  if (hash.includes('type=recovery')) return 'login';
  if (hash.includes('access_token')) return 'dashboard'; // magic-link redirect from email
  const match = hash.match(/^#\/?([a-z-]+)/);
  if (match && (PAGES as string[]).includes(match[1])) return match[1] as Page;
  try {
    const saved = localStorage.getItem('currentPage');
    if (saved && (PAGES as string[]).includes(saved) && !hash) return saved as Page;
  } catch {
    /* storage unavailable */
  }
  return 'home';
}

function App() {
  const { user, loading } = useAuth();
  const [currentPage, setCurrentPage] = useState<Page>(pageFromLocation);

  // Keep the URL hash and the page in sync so pages are linkable and the back button works.
  useEffect(() => {
    const onHash = () => setCurrentPage(pageFromLocation());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('currentPage', currentPage);
    } catch {
      /* storage unavailable */
    }
    if (!window.location.hash.includes('access_token') && !window.location.hash.includes('type=recovery') && window.location.hash !== `#/${currentPage}`) {
      window.location.hash = `/${currentPage}`;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [currentPage]);

  // Once signed in, the auth routes have nothing to show: continue to the app.
  useEffect(() => {
    if (user && (currentPage === 'login' || currentPage === 'signup')) setCurrentPage('home');
  }, [user, currentPage]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background" data-testid="auth-loading">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
      </div>
    );
  }

  // Authentication gate: nothing in the project is reachable until the user has signed up,
  // verified their email and logged in.
  if (!user) return <AuthScreen key={currentPage === 'signup' ? 'signup' : 'login'} initialView={currentPage === 'signup' ? 'signup' : 'login'} />;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-background text-white">
      <Header currentPage={currentPage} onPageChange={setCurrentPage} />
      <main className="relative z-10 pt-16">
        <NewsTicker onOpen={() => setCurrentPage('stock-news')} />
        {currentPage === 'home' && <HomePage onPageChange={setCurrentPage} />}
        {currentPage === 'demo-lab' && <DemoLabPage />}
        {currentPage === 'learner' && <LearnerPage />}
        {currentPage === 'demo' && <DemoTrading />}
        {currentPage === 'demo-commodities' && <DemoCommoditiesTrading />}
        {currentPage === 'options' && (
          <Suspense fallback={<div className="min-h-[60vh] animate-pulse bg-[#050505]" />}>
            <OptionsPage />
          </Suspense>
        )}
        {currentPage === 'about' && <AboutPage onPageChange={setCurrentPage} />}
        {currentPage === 'contact' && <ContactPage />}
        {currentPage === 'news' && <NewsPage onPageChange={setCurrentPage} />}
        {currentPage === 'suggestions' && <TradingSuggestionPage onPageChange={setCurrentPage} />}
        {currentPage === 'calendar' && <EconomicCalendarPage />}
        {currentPage === 'stock-news' && <LiveNewsPage />}
        {currentPage === 'academy' && <AcademyPage onPageChange={setCurrentPage} />}
        {currentPage === 'dashboard' && <DashboardPage onPageChange={setCurrentPage} />}
        {currentPage === 'replay' && <ReplayPage />}
        {currentPage === 'research' && <ResearchPage />}
        {currentPage === 'equity-terminal' && <EquityTerminalPage />}
      </main>
      <Footer onPageChange={setCurrentPage} />
    </div>
  );
}

export default App;
