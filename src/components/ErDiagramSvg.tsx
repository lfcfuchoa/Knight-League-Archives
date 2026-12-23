export function ErDiagramSvg() {
  return (
    <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto p-4">
      <svg
        viewBox="0 0 980 420"
        className="w-full min-w-[780px] h-auto"
        role="img"
        aria-label="Diagrama entidade-relacionamento simplificado do Knight League Core"
      >
        <defs>
          <marker id="arrow" markerWidth="8" markerHeight="6" refX="7" refY="3" orient="auto">
            <path d="M0,0 L8,3 L0,6" fill="none" stroke="#64748B" strokeWidth="1.2" />
          </marker>
        </defs>

        {/* Connection lines */}
        <g stroke="#94A3B8" strokeWidth="1.25" fill="none" markerEnd="url(#arrow)">
          {/* people -> athletes & team_presidents */}
          <path d="M165,70 L240,70" />
          <path d="M100,100 L100,150" />
          {/* teams -> team_presidents, rosters, draft_picks */}
          <path d="M240,180 L175,180" />
          <path d="M320,210 L320,260" />
          <path d="M405,180 L485,180" />
          {/* athletes -> roster_entries & draft_picks */}
          <path d="M320,100 L320,145" strokeDasharray="3 3" />
          <path d="M405,70 L565,70 L565,145" />
          {/* modalities -> modality_positions, rosters, competitions */}
          <path d="M100,320 L100,350" />
          <path d="M180,290 L240,290" />
          <path d="M180,305 L485,305" />
          {/* rosters -> roster_entries */}
          <path d="M405,290 L485,290" />
          {/* competitions -> stages -> matches */}
          <path d="M655,290 L735,290" />
          <path d="M820,320 L820,350" />
          {/* rule_versions -> modalities & competitions */}
          <path d="M740,70 L655,70" />
          {/* game isolation dashed barrier */}
          <path d="M820,175 L820,255" stroke="#B91C1C" strokeDasharray="4 4" />
        </g>

        {/* Entity boxes */}
        {[
          { x: 20, y: 40, w: 145, h: 60, title: 'people', sub: 'identidade base' },
          { x: 240, y: 40, w: 165, h: 60, title: 'athletes', sub: '1:1 people · draft_eligible' },
          { x: 20, y: 150, w: 155, h: 60, title: 'team_presidents', sub: '1 ativo por equipe' },
          { x: 240, y: 150, w: 165, h: 60, title: 'teams (48)', sub: 'KL-01 .. KL-48' },
          { x: 485, y: 145, w: 170, h: 65, title: 'draft_picks (2027)', sub: 'orig / curr team · pick' },
          { x: 20, y: 260, w: 160, h: 60, title: 'modalities (12)', sub: 'formato heterogeneo' },
          { x: 20, y: 350, w: 160, h: 52, title: 'modality_positions', sub: 'posicoes da modalidade' },
          { x: 240, y: 260, w: 165, h: 60, title: 'rosters', sub: 'equipe x mod x temp' },
          { x: 485, y: 260, w: 170, h: 60, title: 'roster_entries', sub: 'atleta + posicoes' },
          { x: 485, y: 350, w: 170, h: 52, title: 'ratings & stats', sub: 'schemas sem valores falsos' },
          { x: 485, y: 40, w: 170, h: 60, title: 'rule_versions', sub: 'imutavel quando travada' },
          { x: 740, y: 40, w: 215, h: 60, title: 'entity_audit_log', sub: 'trilha anti-UPDATE/DELETE' },
          { x: 735, y: 120, w: 220, h: 58, title: 'game_simulation_records', sub: 'sandbox isolado (Game)', warn: true },
          { x: 735, y: 260, w: 220, h: 60, title: 'competitions & stages', sub: 'grupos · fases · temporadas' },
          { x: 735, y: 350, w: 220, h: 52, title: 'matches & participants', sub: 'payload oficial multi-formato' },
        ].map((node) => (
          <g key={node.title} transform={`translate(${node.x},${node.y})`}>
            <rect
              width={node.w}
              height={node.h}
              rx={6}
              fill={node.warn ? '#FEF2F2' : '#F8FAFC'}
              stroke={node.warn ? '#DC2626' : '#CBD5E1'}
              strokeWidth={1}
            />
            <text
              x={12}
              y={24}
              fontFamily="IBM Plex Mono, monospace"
              fontSize={11.5}
              fontWeight={600}
              fill={node.warn ? '#991B1B' : '#0F2942'}
            >
              {node.title}
            </text>
            <text x={12} y={42} fontFamily="Plus Jakarta Sans, sans-serif" fontSize={10.5} fill="#475569">
              {node.sub}
            </text>
          </g>
        ))}

        {/* Barrier label */}
        <rect x="760" y="205" width="170" height="22" rx={4} fill="#FFFFFF" stroke="#FECACA" />
        <text
          x="845"
          y="220"
          textAnchor="middle"
          fontFamily="Plus Jakarta Sans, sans-serif"
          fontSize="10"
          fontWeight={600}
          fill="#B91C1C"
        >
          Escrita automatica bloqueada
        </text>
      </svg>
    </div>
  );
}
