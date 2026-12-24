import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { KNIGHT_LEAGUE_LOGO_URL } from '../competitions';
import { LEAGUE_NAV_ITEMS } from '../navigation';
import { LeagueLink } from '../router';

export function LeagueShell({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen]);

  return (
    <div className="app-layout">
      {menuOpen && (
        <button
          type="button"
          className="mobile-backdrop"
          aria-label="Fechar menu de navegação"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`league-sidebar${menuOpen ? ' is-open' : ''}`}>
        <LeagueLink
          to="/"
          className="institutional-brand"
          onClick={() => setMenuOpen(false)}
        >
          {logoError ? (
            <div className="brand-fallback" aria-hidden="true">KL</div>
          ) : (
            <img
              src={KNIGHT_LEAGUE_LOGO_URL}
              alt="Marca oficial Knight League"
              width={419}
              height={501}
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
            />
          )}
          <span>
            KNIGHT
            <br />
            LEAGUE
            <small>MULTIESPORTIVA</small>
          </span>
        </LeagueLink>

        <div className="sidebar-label">O ECOSSISTEMA</div>

        <nav aria-label="Navegação principal">
          {LEAGUE_NAV_ITEMS.map(({ to, label, icon: Icon, badge }) => (
            <LeagueLink
              key={to}
              to={to}
              exact={to === '/'}
              activeClassName="nav-active"
              onClick={() => setMenuOpen(false)}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{label}</span>
              {badge && <small>{badge}</small>}
            </LeagueLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span className="eyebrow">UMA LIGA. MÚLTIPLAS CONQUISTAS.</span>
          <p>
            O esporte nos une.
            <br />
            A competição nos eleva.
          </p>
        </div>
      </aside>

      <div className="app-content">
        <header className="league-topbar">
          <div className="topbar-leading">
            <button
              className="menu-toggle"
              type="button"
              aria-label={menuOpen ? 'Fechar menu' : 'Abrir menu'}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
            <span>
              KNIGHT LEAGUE <span className="topbar-slash" aria-hidden="true">/</span>{' '}
              <span className="topbar-subtitle">CENTRAL DO CAMPEONATO</span>
            </span>
          </div>

          <LeagueLink to="/draft" className="topbar-draft">
            DRAFT 2027 <ArrowUpRight size={16} aria-hidden="true" />
          </LeagueLink>
        </header>

        <main
          className="league-main"
          data-testid={hydrated ? 'league-ready' : 'league-loading'}
        >
          {children}
        </main>

        <footer className="league-footer">
          <span>KNIGHT LEAGUE</span>
          <span>Identidade oficial · Dados sujeitos à documentação da liga</span>
        </footer>
      </div>
    </div>
  );
}
