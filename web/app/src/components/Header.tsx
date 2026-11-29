import { useState } from 'react';
import { ChevronDown, LayoutDashboard, LogOut, Menu, TrendingUp, X } from 'lucide-react';
import type { Page } from '@/App';
import { useAuth } from '../context/AuthProvider';

interface HeaderProps {
  currentPage: Page;
  onPageChange: (page: Page) => void;
}

interface NavLeaf { label: string; page: Page; badge?: string }
interface NavGroup { label: string; items: NavLeaf[] }
type NavItem = NavLeaf | NavGroup;

const isGroup = (i: NavItem): i is NavGroup => 'items' in i;

const NAV: NavItem[] = [
  { label: 'Home', page: 'home' },
  { label: 'Demo Lab', page: 'demo-lab', badge: 'Pro' },
  { label: 'Learn', items: [{ label: 'Options Academy (full course)', page: 'academy' }, { label: 'Candlestick & chart lessons', page: 'learner' }] },
  { label: 'Practice', items: [{ label: 'Indian market terminal', page: 'demo' }, { label: 'Commodities terminal', page: 'demo-commodities' }] },
  { label: 'Options', page: 'options' },
  { label: 'Research', page: 'research' },
  { label: 'Stock Terminal', page: 'equity-terminal', badge: '₹5L' },
  { label: 'News', items: [{ label: 'Live market news', page: 'stock-news' }, { label: 'Trading suggestions', page: 'suggestions' }, { label: 'Economic calendar', page: 'calendar' }] },
  { label: 'About', page: 'about' },
  { label: 'Contact', page: 'contact' },
];

const linkBase = 'relative rounded-md px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60';
const linkTone = (active: boolean) => (active ? 'text-white' : 'text-white/60 hover:text-white');

export function Header({ currentPage, onPageChange }: HeaderProps) {
  const [open, setOpen] = useState(false);
  const { user, logout } = useAuth();
  const initials = (user?.name || user?.email || '?').trim().slice(0, 1).toUpperCase();
  const go = (p: Page) => { onPageChange(p); setOpen(false); };

  const underline = (active: boolean) => active && <span className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-primary" />;

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/[0.07] bg-[#0b0e14]/85 backdrop-blur-xl" data-testid="site-header">
      <div className="mx-auto flex h-16 max-w-[1500px] items-center justify-between gap-4 px-4 sm:px-6">
        <button onClick={() => go('home')} className="flex items-center gap-2.5 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60" aria-label="Study Stock home">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 shadow-[0_0_18px_rgba(45,212,160,0.35)]">
            <TrendingUp className="h-[18px] w-[18px] text-[#04130b]" strokeWidth={2.6} />
          </span>
          <span className="text-[1.0625rem] font-bold tracking-tight text-white">Study&nbsp;Stock</span>
        </button>

        <nav className="hidden items-center gap-0.5 lg:flex" aria-label="Main">
          {NAV.map((item) =>
            isGroup(item) ? (
              <div key={item.label} className="group relative">
                <button className={`${linkBase} flex items-center gap-1 ${linkTone(item.items.some((s) => s.page === currentPage))}`} aria-haspopup="menu">
                  {item.label}
                  <ChevronDown className="h-3.5 w-3.5 opacity-60 transition-transform group-hover:rotate-180 group-focus-within:rotate-180" />
                  {underline(item.items.some((s) => s.page === currentPage))}
                </button>
                <div className="invisible absolute left-0 top-full z-50 w-60 pt-2 opacity-0 transition-all group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-[#10151d] p-1 shadow-2xl" role="menu">
                    {item.items.map((s) => (
                      <button key={s.page} role="menuitem" onClick={() => go(s.page)} className={`block w-full rounded-lg px-3 py-2 text-left text-sm transition-colors ${currentPage === s.page ? 'bg-white/[0.08] text-white' : 'text-white/70 hover:bg-white/[0.06] hover:text-white'}`}>
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <button key={item.page} onClick={() => go(item.page)} aria-current={currentPage === item.page ? 'page' : undefined} className={`${linkBase} ${linkTone(currentPage === item.page)} flex items-center gap-1.5`}>
                {item.label}
                {item.badge && <span className="rounded bg-emerald-400/15 px-1.5 py-px text-caption font-bold uppercase tracking-wide text-emerald-300">{item.badge}</span>}
                {underline(currentPage === item.page)}
              </button>
            ),
          )}
        </nav>

        <div className="hidden items-center gap-2 lg:flex">
          {user && (
            <div className="group relative">
              <button className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] py-1 pl-1 pr-3 text-sm text-white/80 hover:bg-white/[0.07]" aria-haspopup="menu" data-testid="user-menu">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-emerald-400 to-sky-500 text-xs font-bold text-[#04130b]">{initials}</span>
                <span className="max-w-[120px] truncate font-medium">{user.name}</span>
                <ChevronDown className="h-3.5 w-3.5 opacity-60" />
              </button>
              <div className="invisible absolute right-0 top-full z-50 w-64 pt-2 opacity-0 transition-all group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                <div className="overflow-hidden rounded-xl border border-white/10 bg-[#10151d] p-1 shadow-2xl" role="menu">
                  <div className="border-b border-white/[0.06] px-3 py-2.5">
                    <div className="truncate text-sm font-semibold text-white">{user.name}</div>
                    <div className="truncate text-xs text-white/45">{user.email}</div>
                  </div>
                  <button role="menuitem" onClick={() => go('dashboard')} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-white/75 hover:bg-white/[0.06] hover:text-white"><LayoutDashboard className="h-4 w-4" /> Dashboard</button>
                  <button role="menuitem" onClick={() => logout()} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-rose-300 hover:bg-rose-500/10" data-testid="logout">
                    <LogOut className="h-4 w-4" /> Log out</button>
                </div>
              </div>
            </div>
          )}
        </div>

        <button onClick={() => setOpen(!open)} className="rounded-md p-2 text-white lg:hidden" aria-label={open ? 'Close menu' : 'Open menu'} aria-expanded={open}>
          {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
        </button>
      </div>

      {open && (
        <div className="absolute inset-x-0 top-16 max-h-[calc(100vh-4rem)] overflow-y-auto border-b border-white/10 bg-[#0b0e14] shadow-2xl lg:hidden">
          <nav className="space-y-1 px-4 py-4" aria-label="Mobile">
            {NAV.map((item) =>
              isGroup(item) ? (
                <div key={item.label}>
                  <div className="px-3 pb-1 pt-3 text-xs font-bold uppercase tracking-[0.14em] text-white/35">{item.label}</div>
                  {item.items.map((s) => (
                    <button key={s.page} onClick={() => go(s.page)} className={`block w-full rounded-lg px-3 py-2.5 text-left text-sm ${currentPage === s.page ? 'bg-white/10 text-white' : 'text-white/65'}`}>{s.label}</button>
                  ))}
                </div>
              ) : (
                <button key={item.page} onClick={() => go(item.page)} className={`flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-sm ${currentPage === item.page ? 'bg-white/10 text-white' : 'text-white/65'}`}>
                  {item.label}
                  {item.badge && <span className="rounded bg-emerald-400/15 px-1.5 py-px text-caption font-bold uppercase text-emerald-300">{item.badge}</span>}
                </button>
              ),
            )}
            {user && (
              <div className="mt-2 border-t border-white/10 pt-4">
                <div className="px-3 pb-3 text-xs text-white/45">Signed in as <span className="text-white/80">{user.email}</span></div>
                <div className="flex gap-2">
                  <button className="btn-ghost flex-1" onClick={() => go('dashboard')}>Dashboard</button>
                  <button className="btn-ghost flex-1 !text-rose-300" onClick={() => { setOpen(false); logout(); }}><LogOut className="h-4 w-4" /> Log out</button>
                </div>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
