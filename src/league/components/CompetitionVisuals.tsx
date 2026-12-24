import { useState } from 'react';
import {
  ArrowUpRight,
  CalendarDays,
  GitBranch,
  Medal,
  Shield,
} from 'lucide-react';
import { COMPETITION_IDENTITIES, type CompetitionIdentity } from '../competitions';
import { LeagueLink } from '../router';

function ResilientImage({
  src,
  alt,
  className,
  width,
  height,
  loading,
  fetchPriority,
}: {
  src: string;
  alt: string;
  className: string;
  width: number;
  height: number;
  loading?: 'lazy' | 'eager';
  fetchPriority?: 'high' | 'low' | 'auto';
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      width={width}
      height={height}
      loading={loading}
      fetchPriority={fetchPriority}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

export function CompetitionGrid() {
  return (
    <div className="competition-grid">
      {COMPETITION_IDENTITIES.map((identity, index) => (
        <LeagueLink
          key={identity.id}
          to={identity.path}
          className="competition-card"
          data-competition={identity.id}
        >
          <ResilientImage
            className="card-backdrop"
            src={identity.background}
            alt=""
            width={1601}
            height={900}
            loading="lazy"
          />
          <div className="card-top">
            <span className="eyebrow">KNIGHT LEAGUE</span>
            <ArrowUpRight size={20} aria-hidden="true" />
          </div>
          <ResilientImage
            className="competition-wordmark"
            src={identity.logo}
            alt={`Marca oficial ${identity.name}`}
            width={1125}
            height={489}
            loading="lazy"
          />
          <ResilientImage
            className="card-trophy"
            src={identity.trophy}
            alt={`Troféu oficial ${identity.name}`}
            width={1080}
            height={1920}
            loading="lazy"
          />
          <div className="card-copy">
            <span className="eyebrow">
              {String(index + 1).padStart(2, '0')} / COMPETIÇÃO
            </span>
            <h3>{identity.name}</h3>
            <p>{identity.description}</p>
            <span className="card-action">
              Explorar competição <ArrowUpRight size={16} aria-hidden="true" />
            </span>
          </div>
        </LeagueLink>
      ))}
    </div>
  );
}

export function CompetitionPanels({
  identity,
  section = 'all',
}: {
  identity: CompetitionIdentity;
  section?: 'all' | 'scores' | 'table';
}) {
  return (
    <div className="competition-panels" data-competition={identity.id}>
      {(section === 'all' || section === 'scores') && (
        <section
          className="competition-panel"
          aria-label={`Placares ${identity.name}`}
        >
          <div className="panel-title">
            <h2>
              <Medal size={18} aria-hidden="true" /> Placares
            </h2>
            <span className="status-tag">Dados pendentes</span>
          </div>
          <div className="empty-score">
            <Shield size={26} aria-hidden="true" />
            <span>Partidas ainda não publicadas</span>
            <Shield size={26} aria-hidden="true" />
          </div>
          <p>Os placares serão exibidos após a validação dos resultados oficiais.</p>
        </section>
      )}

      {(section === 'all' || section === 'table') && (
        <section
          className="competition-panel"
          aria-label={`Classificação ${identity.name}`}
        >
          <div className="panel-title">
            <h2>
              <Medal size={18} aria-hidden="true" /> Classificação
            </h2>
            <span className="status-tag">Dados pendentes</span>
          </div>
          <div className="table-scroll">
            <table>
              <caption className="sr-only">
                Classificação oficial {identity.name}
              </caption>
              <thead>
                <tr>
                  <th>Posição</th>
                  <th>Equipe</th>
                  <th>Resultados</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td colSpan={3}>
                    Aguardando classificação oficial. Nenhuma equipe foi inserida.
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}

      {section === 'all' && (
        <>
          <section
            className="competition-panel"
            aria-label={`Chaves ${identity.name}`}
          >
            <div className="panel-title">
              <h2>
                <GitBranch size={18} aria-hidden="true" /> Chaves
              </h2>
              <span className="status-tag">Formato pendente</span>
            </div>
            <div className="empty-detail">
              <GitBranch size={32} aria-hidden="true" />
              <h3>Aguardando chaveamento oficial</h3>
              <p>
                Fases, confrontos e participantes serão apresentados conforme o
                regulamento da modalidade.
              </p>
            </div>
          </section>

          <section
            className="competition-panel"
            aria-label={`Calendário ${identity.name}`}
          >
            <div className="panel-title">
              <h2>
                <CalendarDays size={18} aria-hidden="true" /> Calendário
              </h2>
              <span className="status-tag">Datas pendentes</span>
            </div>
            <div className="empty-detail">
              <CalendarDays size={32} aria-hidden="true" />
              <h3>Nenhuma data oficial recebida</h3>
              <p>
                A agenda será organizada por modalidade, sem estimativas de jogos ou
                eventos.
              </p>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function CompetitionDetail({ identity }: { identity: CompetitionIdentity }) {
  return (
    <div data-competition={identity.id} className="competition-detail">
      <LeagueLink to="/competicoes" className="back-link">
        ← Todas as competições
      </LeagueLink>

      <section
        className="competition-hero"
        aria-label={`Identidade ${identity.name}`}
      >
        <ResilientImage
          className="hero-backdrop"
          src={identity.background}
          alt=""
          width={1601}
          height={900}
          fetchPriority="high"
        />
        <div className="competition-hero-copy">
          <span className="eyebrow">KNIGHT LEAGUE / COMPETIÇÕES</span>
          <ResilientImage
            className="hero-wordmark"
            src={identity.logo}
            alt={`Marca oficial ${identity.name}`}
            width={1125}
            height={489}
          />
          <h1>{identity.name}</h1>
          <p>{identity.label}</p>
          <span className="status-tag">Identidade oficial</span>
        </div>
        <ResilientImage
          className="hero-trophy"
          src={identity.trophy}
          alt={`Troféu oficial ${identity.name}`}
          width={1080}
          height={1920}
        />
      </section>

      <div className="section-heading">
        <div>
          <span className="eyebrow">VISÃO GERAL</span>
          <h2>Acompanhe a competição</h2>
        </div>
        <span className="muted-note">Registros oficiais ainda não recebidos</span>
      </div>

      <CompetitionPanels identity={identity} section="all" />
    </div>
  );
}
