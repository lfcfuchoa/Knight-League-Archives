import type { NextFunction, Request, Response } from 'express';
import { isKnightLeagueGameSource } from '../lib/validators.ts';
import type { AuditDenialFn } from './auth.ts';

/**
 * Isolamento confiavel em duas camadas entre Campeonato Oficial e Knight League Game.
 *
 * Camada 1 (nao falsificavel pelo cliente): verifica `req.auth.system`, derivado
 * exclusivamente da identidade autenticada no servidor (token verificado).
 *
 * Camada 2 (defesa em profundidade): preserva a inspecao declarativa de cabecalhos
 * e campos do payload (`isKnightLeagueGameSource`) para bloquear tentativas de
 * envio de dados do Game mesmo por um principal oficial mal configurado.
 */
export function createSourceIsolationMiddleware(onDenial: AuditDenialFn) {
  return (req: Request, res: Response, next: NextFunction) => {
    const cleanPath = req.path.split('?')[0] || '/';
    const isGameSandbox =
      cleanPath === '/game-isolation' || cleanPath.startsWith('/game-isolation/');

    if (isGameSandbox) {
      return next();
    }

    const principal = req.auth;
    if (!principal) {
      return next();
    }

    // Camada 1: identidade autenticada do Knight League Game nunca acessa dominio oficial
    if (principal.system === 'KNIGHT_LEAGUE_GAME') {
      onDenial(req, 'BLOCKED_GAME_WRITE', 403, 'VERIFIED_GAME_PRINCIPAL_ON_OFFICIAL_DOMAIN');
      res.status(403).json({
        error: {
          code: 'GAME_SOURCE_FORBIDDEN',
          message:
            'Acesso bloqueado: a identidade autenticada do Knight League Game nao pode acessar ou alterar dados oficiais do Campeonato.',
        },
      });
      return;
    }

    // Qualquer mutacao oficial exige origem de sistema oficial verificada pelo servidor
    const isWrite = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
    if (
      isWrite &&
      principal.system !== 'OFFICIAL_ADMIN' &&
      principal.system !== 'OFFICIAL_PORTAL'
    ) {
      onDenial(req, 'ACCESS_DENIED', 403, `UNTRUSTED_SYSTEM_ORIGIN:${principal.system}`);
      res.status(403).json({
        error: {
          code: 'UNTRUSTED_SYSTEM_ORIGIN',
          message:
            'Operacao oficial bloqueada: a origem do sistema autenticado nao esta autorizada para escrita oficial.',
        },
      });
      return;
    }

    // Camada 2: inspecao declarativa complementar (nao substitui Camada 1)
    if (isWrite) {
      const check = isKnightLeagueGameSource(req, req.body as Record<string, unknown> | undefined);
      if (check.blocked) {
        onDenial(req, 'BLOCKED_GAME_WRITE', 403, 'DECLARED_GAME_SOURCE_ON_OFFICIAL_DOMAIN');
        res.status(403).json({
          error: {
            code: 'GAME_RESULT_OVERWRITE_FORBIDDEN',
            message:
              'Operacao bloqueada: sinais de origem do Knight League Game nao podem alterar dados oficiais do Campeonato.',
          },
        });
        return;
      }
    }

    next();
  };
}
