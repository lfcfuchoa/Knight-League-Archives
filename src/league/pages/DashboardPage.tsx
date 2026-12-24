import {
  ArrowUpRight,
  Crosshair,
  Layers,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { CompetitionGrid } from '../components/CompetitionVisuals';
import { LeagueLink } from '../router';

export function DashboardPage() {
  return (
    <div className="dashboard">
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">BEM-VINDO À KNIGHT LEAGUE</p>
          <h1>
            O jogo começa aqui<span>.</span>
          </h1>
          <p>
            Um ecossistema multiesportivo. Uma identidade. Infinitas conquistas.
          </p>
        </div>
        <span className="institutional-tag">
          <ShieldCheck size={15} aria-hidden="true" /> IDENTIDADE OFICIAL
        </span>
      </div>

      <section className="overview-stats" aria-label="Estrutura prevista">
        <LeagueLink to="/modalidades">
          <Layers size={22} aria-hidden="true" />
          <div>
            <strong className="tabular-nums">
              12 <span>modalidades</span>
            </strong>
            <p>Previstas na missão da liga</p>
          </div>
          <ArrowUpRight size={17} aria-hidden="true" />
        </LeagueLink>

        <LeagueLink to="/equipes">
          <Users size={22} aria-hidden="true" />
          <div>
            <strong className="tabular-nums">
              48 <span>equipes</span>
            </strong>
            <p>Cadastros oficiais pendentes</p>
          </div>
          <ArrowUpRight size={17} aria-hidden="true" />
        </LeagueLink>

        <LeagueLink to="/draft">
          <Crosshair size={22} aria-hidden="true" />
          <div>
            <strong className="tabular-nums">
              2027 <span>Draft</span>
            </strong>
            <p>A próxima edição da liga</p>
          </div>
          <ArrowUpRight size={17} aria-hidden="true" />
        </LeagueLink>
      </section>

      <section aria-label="Competições">
        <div className="section-heading">
          <div>
            <span className="eyebrow">TRÊS IDENTIDADES. UMA KNIGHT LEAGUE.</span>
            <h2>O palco das conquistas</h2>
          </div>
          <LeagueLink to="/competicoes">
            Todas as competições <ArrowUpRight size={17} aria-hidden="true" />
          </LeagueLink>
        </div>
        <CompetitionGrid />
      </section>

      <section className="draft-feature" aria-label="Próxima edição do Draft">
        <div className="draft-emblem">
          <Crosshair size={60} strokeWidth={1} aria-hidden="true" />
        </div>
        <div>
          <span className="eyebrow">O PRÓXIMO CAPÍTULO</span>
          <h2>
            Draft <span className="tabular-nums">2027</span>
          </h2>
          <p>Uma nova edição. Novas possibilidades para a Knight League.</p>
          <small>
            Datas, participantes e escolhas aguardam documentação oficial.
          </small>
        </div>
        <LeagueLink to="/draft" className="primary-action">
          Explorar o Draft <ArrowUpRight size={18} aria-hidden="true" />
        </LeagueLink>
      </section>

      <section className="documentation-note" aria-label="Estado do protótipo">
        <ShieldCheck size={23} aria-hidden="true" />
        <div>
          <h2>Compromisso com os dados oficiais</h2>
          <p>
            A identidade visual já é oficial. Equipes, atletas, regulamentos e
            resultados serão publicados após o recebimento e a validação da
            documentação da liga.
          </p>
        </div>
        <span className="status-tag">Documentação pendente</span>
      </section>
    </div>
  );
}
