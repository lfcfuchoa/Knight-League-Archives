import React from 'react';
import { LeagueLink } from '../router';

interface ErrorBoundaryState {
  hasError: boolean;
}

export class LeagueErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="boundary-screen">
        <div className="boundary-card">
          <h1>Não foi possível carregar esta página</h1>
          <p>
            Ocorreu um erro inesperado na interface. Você pode tentar novamente ou
            voltar ao início.
          </p>
          <div className="boundary-actions">
            <button
              type="button"
              className="primary-action"
              onClick={() => this.setState({ hasError: false })}
            >
              Tentar novamente
            </button>
            <LeagueLink
              to="/"
              className="secondary-action"
              onClick={() => this.setState({ hasError: false })}
            >
              Voltar ao início
            </LeagueLink>
          </div>
        </div>
      </div>
    );
  }
}
