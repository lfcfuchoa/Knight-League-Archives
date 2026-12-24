import { getCompetitionIdentity, type CompetitionId } from '../competitions';
import { CompetitionDetail, CompetitionGrid } from '../components/CompetitionVisuals';
import { LeaguePage } from '../components/LeaguePage';

export function CompetitionsPage() {
  return (
    <LeaguePage
      title="Competições"
      description="Três identidades. Uma liga. Conheça as competições da Knight League."
    >
      <CompetitionGrid />
      <p className="data-notice">
        Participantes, fases e formatos aguardam documentação oficial por modalidade.
      </p>
    </LeaguePage>
  );
}

export function CompetitionIdentityPage({ id }: { id: CompetitionId }) {
  const identity = getCompetitionIdentity(id);
  return <CompetitionDetail identity={identity} />;
}
