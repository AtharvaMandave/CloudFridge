import { useState } from 'react';
import {
  Activity,
  CheckSquare,
  GitFork,
  History,
  Layers,
  LayoutDashboard,
  Menu,
  ShieldAlert,
  ShieldCheck,
  Sunset,
  X,
} from 'lucide-react';
import { NavLink, Outlet } from 'react-router-dom';
import { useHealthQuery } from '../../hooks/useHealthQuery';
import { useWorkspace } from '../../hooks/useWorkspace';

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Overview', icon: LayoutDashboard },
  { to: '/services', label: 'Projects & Services', icon: Layers },
  { to: '/dependency-map', label: 'Dependency Map', icon: GitFork },
  { to: '/traffic', label: 'Traffic Explorer', icon: Activity },
  { to: '/assessments', label: 'Retirement Assessment', icon: ShieldCheck },
  { to: '/history', label: 'Assessment History', icon: History },
  { to: '/tasks', label: 'Migration Tasks', icon: CheckSquare },
];

export function AppLayout() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { data: health, isLoading, isError } = useHealthQuery();
  const {
    selectedProject,
    setSelectedProject,
    selectedEnvironment,
    setSelectedEnvironment,
    projects,
    availableEnvironments,
  } = useWorkspace();

  const statusBadge = (() => {
    if (isLoading) {
      return {
        label: 'Checking API...',
        className: 'border-slate-700 bg-slate-800/80 text-slate-300',
        dotClass: 'bg-slate-400',
      };
    }
    if (isError || !health) {
      return {
        label: 'API Unreachable',
        className: 'border-rose-500/40 bg-rose-950/60 text-rose-200',
        dotClass: 'bg-rose-400',
      };
    }
    if (health.status === 'ok') {
      return {
        label: 'API & DB Healthy',
        className: 'border-emerald-500/40 bg-emerald-950/60 text-emerald-200',
        dotClass: 'bg-emerald-400',
      };
    }
    return {
      label: `Degraded (DB: ${health.database.status})`,
      className: 'border-amber-500/40 bg-amber-950/60 text-amber-200',
      dotClass: 'bg-amber-400',
    };
  })();

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    [
      'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
      isActive
        ? 'bg-sunset-500/15 text-sunset-100 border border-sunset-500/30'
        : 'text-slate-300 hover:bg-slate-800/80 hover:text-white border border-transparent',
    ].join(' ');

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col lg:flex-row">
      <aside className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col lg:border-r lg:border-slate-800 bg-slate-900/60 print:hidden">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sunset-500/20 text-sunset-500 border border-sunset-500/30">
            <Sunset className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-semibold tracking-tight text-white">SunsetOps</p>
            <p className="text-xs text-slate-400">Know before you decommission.</p>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} end={item.to === '/'} className={navLinkClass}>
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 m-3 rounded-lg border border-slate-800 bg-slate-950/70">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-200">
            <ShieldAlert className="h-4 w-4 text-sunset-500 shrink-0" />
            <span>Advisory-Only Platform</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            Assessments require human review. SunsetOps never shuts down infrastructure
            automatically.
          </p>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/90 backdrop-blur px-4 sm:px-6 py-3 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((prev) => !prev)}
                className="lg:hidden inline-flex items-center justify-center rounded-md p-2 text-slate-300 hover:bg-slate-800 hover:text-white"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
              </button>
              <div className="lg:hidden flex items-center gap-2">
                <Sunset className="h-5 w-5 text-sunset-500" />
                <span className="font-semibold text-white">SunsetOps</span>
              </div>

              <div className="hidden sm:flex items-center gap-2">
                <label htmlFor="global-project-select" className="sr-only">
                  Filter by project
                </label>
                <select
                  id="global-project-select"
                  value={selectedProject}
                  onChange={(e) => setSelectedProject(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sunset-500 focus:outline-none"
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.projectId} value={p.projectId}>
                      {p.name} ({p.projectId})
                    </option>
                  ))}
                </select>

                <label htmlFor="global-env-select" className="sr-only">
                  Active environment
                </label>
                <select
                  id="global-env-select"
                  value={selectedEnvironment}
                  onChange={(e) => setSelectedEnvironment(e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 focus:border-sunset-500 focus:outline-none"
                >
                  {availableEnvironments.map((env) => (
                    <option key={env} value={env}>
                      env: {env}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${statusBadge.className}`}
            >
              <span className={`h-2 w-2 rounded-full ${statusBadge.dotClass}`} />
              <span>{statusBadge.label}</span>
            </div>
          </div>

          {mobileMenuOpen ? (
            <nav
              className="lg:hidden mt-3 pt-3 border-t border-slate-800 space-y-1"
              aria-label="Mobile navigation"
            >
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.to === '/'}
                    className={navLinkClass}
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </NavLink>
                );
              })}
            </nav>
          ) : null}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
