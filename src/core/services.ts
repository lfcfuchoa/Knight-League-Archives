import { defaultCoreClient } from './clients';
import type { CoreHttpClient } from './httpClient';
import type {
  CoreAthleteDetailDto,
  CoreAthleteListItemDto,
  CoreCompetitionListItemDto,
  CoreDraftByYearDto,
  CoreGameIsolationResponseDto,
  CoreHealthDto,
  CoreItemEnvelope,
  CoreListEnvelope,
  CoreMatchListItemDto,
  CoreModalityDto,
  CorePersonDetailDto,
  CoreRatingDefinitionListItemDto,
  CoreRosterListItemDto,
  CoreRuleVersionListItemDto,
  CoreSeasonListItemDto,
  CoreStatDefinitionListItemDto,
  CoreTeamDto,
} from './dto';
import {
  CoreAthleteDetailSchema,
  CoreAthleteListItemSchema,
  CoreCompetitionListItemSchema,
  CoreDraftByYearSchema,
  CoreGameIsolationResponseSchema,
  CoreHealthSchema,
  CoreMatchListItemSchema,
  CoreModalitySchema,
  CorePersonDetailSchema,
  CoreRatingDefinitionListItemSchema,
  CoreRosterListItemSchema,
  CoreRuleVersionListItemSchema,
  CoreSeasonListItemSchema,
  CoreStatDefinitionListItemSchema,
  CoreTeamSchema,
  createItemEnvelopeSchema,
  createListEnvelopeSchema,
} from './validators';

/**
 * Servicos por dominio preparados segundo os contratos reais da Missao 02.6.
 * O cliente padrao e `DisabledCoreClient`: todas as chamadas sao bloqueadas
 * antes de qualquer acesso a rede e sem fallback para mocks.
 *
 * Nenhuma operacao de escrita oficial e habilitada nesta missao.
 */
export function createCoreServices(client: CoreHttpClient = defaultCoreClient) {
  return {
    health: {
      get: () =>
        client.request<CoreHealthDto>({
          method: 'GET',
          path: '/health',
          validate: (p) => CoreHealthSchema.parse(p) as CoreHealthDto,
        }),
    },
    modalities: {
      list: (regulation_status?: string) =>
        client.request<CoreListEnvelope<CoreModalityDto>>({
          method: 'GET',
          path: '/modalities',
          query: { regulation_status },
          validate: (p) => createListEnvelopeSchema(CoreModalitySchema).parse(p) as CoreListEnvelope<CoreModalityDto>,
        }),
      get: (id: string) =>
        client.request<CoreItemEnvelope<CoreModalityDto>>({
          method: 'GET',
          path: `/modalities/${encodeURIComponent(id)}`,
          validate: (p) => createItemEnvelopeSchema(CoreModalitySchema).parse(p) as CoreItemEnvelope<CoreModalityDto>,
        }),
    },
    teams: {
      list: (params?: { search?: string; status?: string }) =>
        client.request<CoreListEnvelope<CoreTeamDto>>({
          method: 'GET',
          path: '/teams',
          query: params,
          validate: (p) => createListEnvelopeSchema(CoreTeamSchema).parse(p) as CoreListEnvelope<CoreTeamDto>,
        }),
      get: (id: string) =>
        client.request<CoreItemEnvelope<CoreTeamDto>>({
          method: 'GET',
          path: `/teams/${encodeURIComponent(id)}`,
          validate: (p) => createItemEnvelopeSchema(CoreTeamSchema).parse(p) as CoreItemEnvelope<CoreTeamDto>,
        }),
    },
    people: {
      /** Restrito: contem document_code e birth_date (C14 pendente). */
      get: (id: string) =>
        client.request<CoreItemEnvelope<CorePersonDetailDto>>({
          method: 'GET',
          path: `/people/${encodeURIComponent(id)}`,
          validate: (p) => createItemEnvelopeSchema(CorePersonDetailSchema).parse(p) as CoreItemEnvelope<CorePersonDetailDto>,
        }),
    },
    athletes: {
      list: (params?: { search?: string; status?: string; draft_eligible?: 'true' | '1' }) =>
        client.request<CoreListEnvelope<CoreAthleteListItemDto>>({
          method: 'GET',
          path: '/athletes',
          query: params,
          validate: (p) =>
            createListEnvelopeSchema(CoreAthleteListItemSchema).parse(p) as CoreListEnvelope<CoreAthleteListItemDto>,
        }),
      get: (id: string) =>
        client.request<CoreItemEnvelope<CoreAthleteDetailDto>>({
          method: 'GET',
          path: `/athletes/${encodeURIComponent(id)}`,
          validate: (p) =>
            createItemEnvelopeSchema(CoreAthleteDetailSchema).parse(p) as CoreItemEnvelope<CoreAthleteDetailDto>,
        }),
    },
    rosters: {
      list: (params?: { team_id?: string; modality_id?: string; season_id?: string }) =>
        client.request<CoreListEnvelope<CoreRosterListItemDto>>({
          method: 'GET',
          path: '/rosters',
          query: params,
          validate: (p) =>
            createListEnvelopeSchema(CoreRosterListItemSchema).parse(p) as CoreListEnvelope<CoreRosterListItemDto>,
        }),
    },
    draft: {
      getByYear: (year: number, round?: number) =>
        client.request<CoreItemEnvelope<CoreDraftByYearDto>>({
          method: 'GET',
          path: `/draft/${year}`,
          query: { round },
          validate: (p) => createItemEnvelopeSchema(CoreDraftByYearSchema).parse(p) as CoreItemEnvelope<CoreDraftByYearDto>,
        }),
    },
    seasons: {
      list: () =>
        client.request<CoreListEnvelope<CoreSeasonListItemDto>>({
          method: 'GET',
          path: '/seasons',
          validate: (p) =>
            createListEnvelopeSchema(CoreSeasonListItemSchema).parse(p) as CoreListEnvelope<CoreSeasonListItemDto>,
        }),
    },
    competitions: {
      list: (params?: { modality_id?: string; season_id?: string }) =>
        client.request<CoreListEnvelope<CoreCompetitionListItemDto>>({
          method: 'GET',
          path: '/competitions',
          query: params,
          validate: (p) =>
            createListEnvelopeSchema(CoreCompetitionListItemSchema).parse(p) as CoreListEnvelope<CoreCompetitionListItemDto>,
        }),
    },
    matches: {
      list: (params?: { competition_id?: string; modality_id?: string; status?: string }) =>
        client.request<CoreListEnvelope<CoreMatchListItemDto>>({
          method: 'GET',
          path: '/matches',
          query: params,
          validate: (p) =>
            createListEnvelopeSchema(CoreMatchListItemSchema).parse(p) as CoreListEnvelope<CoreMatchListItemDto>,
        }),
    },
    ratingsStats: {
      listRatingDefinitions: () =>
        client.request<CoreListEnvelope<CoreRatingDefinitionListItemDto>>({
          method: 'GET',
          path: '/ratings-stats/ratings/definitions',
          validate: (p) =>
            createListEnvelopeSchema(CoreRatingDefinitionListItemSchema).parse(p) as CoreListEnvelope<CoreRatingDefinitionListItemDto>,
        }),
      listStatDefinitions: () =>
        client.request<CoreListEnvelope<CoreStatDefinitionListItemDto>>({
          method: 'GET',
          path: '/ratings-stats/stats/definitions',
          validate: (p) =>
            createListEnvelopeSchema(CoreStatDefinitionListItemSchema).parse(p) as CoreListEnvelope<CoreStatDefinitionListItemDto>,
        }),
    },
    rules: {
      list: (modality_id?: string) =>
        client.request<CoreListEnvelope<CoreRuleVersionListItemDto>>({
          method: 'GET',
          path: '/rules',
          query: { modality_id },
          validate: (p) =>
            createListEnvelopeSchema(CoreRuleVersionListItemSchema).parse(p) as CoreListEnvelope<CoreRuleVersionListItemDto>,
        }),
    },
    gameIsolation: {
      list: () =>
        client.request<CoreGameIsolationResponseDto>({
          method: 'GET',
          path: '/game-isolation/records',
          validate: (p) => CoreGameIsolationResponseSchema.parse(p) as CoreGameIsolationResponseDto,
        }),
    },
  };
}

export const coreServices = createCoreServices(defaultCoreClient);
