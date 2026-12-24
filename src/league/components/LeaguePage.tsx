import React from 'react';
import type { CoreQueryState } from '../../core/dto';
import {
  toLegacyQueryState,
  type IntegrationState,
  type IntegrationStatus,
} from '../../core/states';

const INTEGRATION_MESSAGES: Record<
  Exclude<IntegrationStatus, 'SUCCESS' | 'IDLE' | 'UNAVAILABLE'>,
  string
> = {
  LOADING: 'Consultando dados oficiais do Core…',
  EMPTY: 'O Core não retornou registros para esta consulta.',
  UNAUTHORIZED: 'Autenticação necessária ou sessão expirada para acessar estes dados.',
  FORBIDDEN: 'Você não possui permissão para acessar estes dados.',
  VALIDATION_ERROR: 'A solicitação não pôde ser processada com os parâmetros informados.',
  SERVER_ERROR: 'O serviço oficial encontrou um erro interno temporário.',
  NETWORK_ERROR: 'Não foi possível conectar ao serviço oficial. Nenhum dado local foi usado como substituto.',
  CONTRACT_ERROR: 'A resposta recebida não corresponde ao contrato oficial esperado.',
};

export function DataStatePanel<T>({
  state,
  integrationState,
  onRetry,
  children,
}: {
  state?: CoreQueryState<T>;
  integrationState?: IntegrationState<T>;
  onRetry?: () => void;
  children?: (data: T) => React.ReactNode;
}) {
  if (integrationState) {
    if (integrationState.status === 'SUCCESS') {
      return integrationState.data !== undefined ? (
        <>{children?.(integrationState.data) ?? null}</>
      ) : (
        <section className="official-empty" aria-label="Disponibilidade dos dados" data-integration-status="EMPTY">
          <p role="status">{INTEGRATION_MESSAGES.EMPTY}</p>
        </section>
      );
    }
    if (integrationState.status === 'IDLE' || integrationState.status === 'UNAVAILABLE') {
      return (
        <section className="official-empty" aria-label="Disponibilidade dos dados">
          <h2>Aguardando documentação oficial</h2>
          <p>
            Os dados desta seção serão apresentados após o recebimento e a validação da
            documentação da Knight League.
          </p>
          <p>Nenhum resultado, estatística ou regulamento foi criado.</p>
        </section>
      );
    }

    const status = integrationState.status;
    const isError =
      status === 'VALIDATION_ERROR' ||
      status === 'SERVER_ERROR' ||
      status === 'NETWORK_ERROR' ||
      status === 'CONTRACT_ERROR';
    const isAuth = status === 'UNAUTHORIZED' || status === 'FORBIDDEN';
    const isLoading = status === 'LOADING';

    return (
      <section
        className="official-empty"
        aria-label="Disponibilidade dos dados"
        aria-busy={isLoading}
        data-integration-status={status}
      >
        <p role={isError || isAuth ? 'alert' : 'status'}>
          {integrationState.message ?? INTEGRATION_MESSAGES[status]}
        </p>
        {isLoading && (
          <div className="loading-skeleton" aria-hidden="true">
            <div className="skeleton-line" />
            <div className="skeleton-line short" />
          </div>
        )}
        {isError && integrationState.retryable !== false && onRetry && (
          <button type="button" className="primary-action retry-action" onClick={onRetry}>
            Tentar novamente
          </button>
        )}
      </section>
    );
  }

  const resolvedState: CoreQueryState<T> =
    state ?? toLegacyQueryState<T>({ status: 'UNAVAILABLE' });

  if (resolvedState.status === 'ready') {
    return <>{children?.(resolvedState.data) ?? null}</>;
  }

  if (resolvedState.status === 'awaiting-contract') {
    return (
      <section className="official-empty" aria-label="Disponibilidade dos dados">
        <h2>Aguardando documentação oficial</h2>
        <p>
          Os dados desta seção serão apresentados após o recebimento e a validação da
          documentação da Knight League.
        </p>
        <p>Nenhum resultado, estatística ou regulamento foi criado.</p>
      </section>
    );
  }

  const messages: Record<
    Exclude<CoreQueryState<T>['status'], 'ready' | 'awaiting-contract'>,
    string
  > = {
    loading: 'Consultando dados oficiais do Core…',
    empty: 'O Core não retornou registros para esta consulta.',
    authentication: 'A sessão ou a permissão de acesso ao Core precisa ser validada.',
    error: 'Não foi possível consultar os dados oficiais. Nenhum dado local foi usado como substituto.',
  };

  return (
    <section
      className="official-empty"
      aria-label="Disponibilidade dos dados"
      aria-busy={resolvedState.status === 'loading'}
    >
      <p role={resolvedState.status === 'error' ? 'alert' : 'status'}>
        {messages[resolvedState.status]}
      </p>
      {resolvedState.status === 'loading' && (
        <div className="loading-skeleton" aria-hidden="true">
          <div className="skeleton-line" />
          <div className="skeleton-line short" />
        </div>
      )}
      {resolvedState.status === 'error' && onRetry && (
        <button type="button" className="primary-action retry-action" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </section>
  );
}

export function LeaguePage({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: React.ReactNode;
}) {
  return (
    <section aria-label={title} className="league-page">
      <p className="eyebrow page-eyebrow">KNIGHT LEAGUE / CAMPEONATO</p>
      <h1>{title}</h1>
      <p className="page-description">{description}</p>
      {children ?? <DataStatePanel state={{ status: 'awaiting-contract' }} />}
    </section>
  );
}
