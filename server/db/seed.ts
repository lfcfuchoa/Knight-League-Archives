import type { KnightDb } from './connection.ts';
import { withTransaction } from './connection.ts';
import { recordAuditLog } from '../lib/audit.ts';
import { nowIso } from '../lib/id.ts';

export interface SeedSummary {
  seeded: boolean;
  modalitiesCount: number;
  teamsCount: number;
  draftPicksCount: number;
  seasonsCount: number;
  ruleVersionsCount: number;
}

export function seedInitialData(db: KnightDb): SeedSummary {
  const existingModalities = (
    db.prepare('SELECT COUNT(*) AS count FROM modalities').get() as { count: number }
  ).count;
  const existingTeams = (
    db.prepare('SELECT COUNT(*) AS count FROM teams').get() as { count: number }
  ).count;

  let seeded = false;

  withTransaction(db, () => {
    const ts = nowIso();

    // 1. Temporada inicial (planejada para 2027)
    const seasonId = 'season-2027';
    const hasSeason = db.prepare('SELECT id FROM seasons WHERE id = ?').get(seasonId);
    if (!hasSeason) {
      seeded = true;
      db.prepare(
        `INSERT INTO seasons (id, code, name, year, status, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        seasonId,
        'S2027',
        'Temporada 2027',
        2027,
        'PLANNED',
        'Temporada inaugural planejada. Datas oficiais aguardando publicacao do calendario.',
        ts,
        ts
      );
      recordAuditLog(db, {
        entityType: 'season',
        entityId: seasonId,
        action: 'CREATE',
        after: { code: 'S2027', name: 'Temporada 2027', year: 2027, status: 'PLANNED' },
        actor: 'seed',
        source: 'INITIAL_SEED',
        reason: 'Cadastro inicial da temporada 2027',
      });
    }

    // 2. Versao base de regras (pendente — sem fixar regulamentos ainda nao homologados)
    const baseRuleId = 'rule-core-0-1-0';
    const hasRule = db.prepare('SELECT id FROM rule_versions WHERE id = ?').get(baseRuleId);
    if (!hasRule) {
      seeded = true;
      db.prepare(
        `INSERT INTO rule_versions (
          id, code, modality_id, competition_id, version_tag, title, summary,
          status, rules_payload_json, is_locked, created_by, created_at, updated_at
        ) VALUES (?, ?, NULL, NULL, ?, ?, ?, ?, ?, 0, 'seed', ?, ?)`
      ).run(
        baseRuleId,
        'CORE-RULES-0.1.0',
        '0.1.0-pending',
        'Regulamento Base Knight League Core (Pendente)',
        'Estrutura inicial de governanca e versionamento. Regulamentos esportivos das 12 modalidades e regras finais do Draft 2027 permanecem pendentes de homologacao.',
        'PENDING',
        JSON.stringify({
          pendingHomologation: true,
          gameResultsCanOverwriteOfficial: false,
          enginesImplemented: false,
          note: 'Nenhum regulamento especifico foi fixado automaticamente.',
        }),
        ts,
        ts
      );
    }

    // 3. As 12 modalidades oficiais (slots estruturais com regulamento pendente e engine nao implementada)
    if (existingModalities === 0) {
      seeded = true;
      const insertModality = db.prepare(
        `INSERT INTO modalities (
          id, code, name, slug, category, description, match_format_type,
          match_format_schema_json, roster_min_size, roster_max_size,
          regulation_status, engine_status, active_rule_version_id,
          is_provisional, display_order, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'CUSTOM_PENDING', NULL, NULL, NULL, 'PENDING', 'NOT_IMPLEMENTED', ?, 1, ?, ?, ?)`
      );

      for (let i = 1; i <= 12; i++) {
        const num = String(i).padStart(2, '0');
        const id = `mod-${num}`;
        const code = `MOD-${num}`;
        const name = `Modalidade ${num}`;
        const slug = `modalidade-${num}`;
        insertModality.run(
          id,
          code,
          name,
          slug,
          'PENDING_CLASSIFICATION',
          'Slot oficial de modalidade da Knight League. Nome, formato de partida, posicoes e regulamento pendentes de definicao oficial.',
          baseRuleId,
          i,
          ts,
          ts
        );
      }

      recordAuditLog(db, {
        entityType: 'modality',
        entityId: 'BATCH-MOD-01-12',
        action: 'CREATE',
        after: { count: 12, regulation_status: 'PENDING', engine_status: 'NOT_IMPLEMENTED' },
        actor: 'seed',
        source: 'INITIAL_SEED',
        reason: 'Cadastro estrutural das 12 modalidades oficiais sem fixar regulamentos pendentes',
      });
    }

    // 4. As 48 equipes oficiais (registros iniciais editaveis — prontos para nominacao oficial)
    if (existingTeams === 0) {
      seeded = true;
      const insertTeam = db.prepare(
        `INSERT INTO teams (
          id, code, name, short_name, slug, city, country, founded_year,
          status, is_official, is_provisional, official_order, notes, metadata_json,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, NULL, NULL, NULL, 'PENDING_SETUP', 1, 1, ?, ?, NULL, ?, ?)`
      );

      for (let i = 1; i <= 48; i++) {
        const num = String(i).padStart(2, '0');
        insertTeam.run(
          `team-${num}`,
          `KL-${num}`,
          `Equipe Oficial ${num}`,
          `EQ${num}`,
          `equipe-oficial-${num}`,
          i,
          'Registro oficial inicial aguardando nominacao definitiva, cidade/pais e designacao de presidente.',
          ts,
          ts
        );
      }

      recordAuditLog(db, {
        entityType: 'team',
        entityId: 'BATCH-KL-01-48',
        action: 'CREATE',
        after: { count: 48, is_official: 1, status: 'PENDING_SETUP' },
        actor: 'seed',
        source: 'INITIAL_SEED',
        reason: 'Cadastro inicial das 48 equipes oficiais da Knight League',
      });
    }

    // 5. Draft de 2027 (ordem pendente de confirmacao, 48 escolhas base na Rodada 1)
    const draftId = 'draft-2027';
    const hasDraft = db.prepare('SELECT id FROM draft_events WHERE id = ?').get(draftId);
    if (!hasDraft) {
      seeded = true;
      db.prepare(
        `INSERT INTO draft_events (
          id, code, year, name, status, rounds_count, modality_id, rule_version_id,
          scheduled_date, notes, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'ORDER_PENDING', NULL, NULL, ?, NULL, ?, ?, ?)`
      ).run(
        draftId,
        'DRAFT-2027',
        2027,
        'Draft Oficial Knight League 2027',
        baseRuleId,
        'Ordem inicial de 48 escolhas da Rodada 1 registrada como referencia editavel. Numero total de rodadas e regras de loteria/ordem aguardam homologacao.',
        ts,
        ts
      );

      const allTeams = db
        .prepare('SELECT id, official_order FROM teams ORDER BY official_order ASC LIMIT 48')
        .all() as Array<{ id: string; official_order: number }>;

      const insertPick = db.prepare(
        `INSERT INTO draft_picks (
          id, draft_event_id, round_number, pick_in_round, overall_pick,
          original_team_id, current_team_id, selected_athlete_id, status, notes, updated_at
        ) VALUES (?, ?, 1, ?, ?, ?, ?, NULL, 'OPEN', ?, ?)`
      );

      allTeams.forEach((team, idx) => {
        const pickNum = idx + 1;
        const padded = String(pickNum).padStart(2, '0');
        insertPick.run(
          `draft-2027-r1-p${padded}`,
          draftId,
          pickNum,
          pickNum,
          team.id,
          team.id,
          'Posicao inicial provisoria — ordem definitiva pendente de sorteio/homologacao.',
          ts
        );
      });

      recordAuditLog(db, {
        entityType: 'draft_event',
        entityId: draftId,
        action: 'CREATE',
        after: { year: 2027, status: 'ORDER_PENDING', round1Picks: allTeams.length },
        actor: 'seed',
        source: 'INITIAL_SEED',
        reason: 'Registro inicial do evento Draft 2027 e das 48 posicoes base da Rodada 1',
      });
    }
  });

  return {
    seeded,
    modalitiesCount: (db.prepare('SELECT COUNT(*) AS count FROM modalities').get() as { count: number }).count,
    teamsCount: (db.prepare('SELECT COUNT(*) AS count FROM teams').get() as { count: number }).count,
    draftPicksCount: (
      db.prepare("SELECT COUNT(*) AS count FROM draft_picks WHERE draft_event_id = 'draft-2027'").get() as {
        count: number;
      }
    ).count,
    seasonsCount: (db.prepare('SELECT COUNT(*) AS count FROM seasons').get() as { count: number }).count,
    ruleVersionsCount: (db.prepare('SELECT COUNT(*) AS count FROM rule_versions').get() as { count: number }).count,
  };
}
