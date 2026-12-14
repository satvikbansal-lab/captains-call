'use client';

import { useCareer } from '@/lib/career/store';
import { blockingEvents } from '@/lib/career/progression';
import { teamById, venueById } from '@/lib/career/world';
import type { MatchRecord } from '@/lib/career/types';
import type { MatchSpec } from '@/lib/career/matchSetup';

// After the match: the result, your performance, what the papers say, and how
// your career moved.

function Delta({ label, a, b, unit = '' }: { label: string; a: number; b: number; unit?: string }) {
  const d = Math.round((b - a) * 10) / 10;
  return (
    <div className="statbox"><b>{unit === '₹' ? `₹${b}L` : b}</b><span>{label} <span className={`delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}`}>{d > 0 ? `+${d}` : d < 0 ? d : '±0'}</span></span></div>
  );
}

export default function PostMatch({ record, spec, before, onContinue, onEvent }: {
  record: MatchRecord;
  spec: MatchSpec;
  before: { reputation: number; confidence: number; money: number };
  onContinue: () => void;
  onEvent: (eventId: string) => void;
}) {
  const { career } = useCareer();
  if (!career) return null;
  const us = teamById(career.teamId);
  const them = teamById(record.opponent);
  const won = record.result === 'won';
  const news = spec.kind === 'career' ? career.news[0] : null;
  const next = spec.kind === 'career' ? blockingEvents(career)[0] : undefined;
  const sr = record.bat && record.bat.balls ? Math.round((record.bat.runs / record.bat.balls) * 100) : 0;

  return (
    <div className="post">
      <div className="post-hero">
        <h3>{spec.competition} · {venueById(record.venue).name}</h3>
        <h1 className={won ? 'won' : record.result === 'lost' ? 'lost' : ''} style={{ fontSize: 'clamp(40px, 9vw, 72px)' }}>{won ? 'Victory' : record.result === 'tied' ? 'Tied' : 'Defeat'}</h1>
        <p className="dim">{won ? us.nation : record.result === 'tied' ? 'Nobody' : them.nation} won {record.result === 'tied' ? '' : record.margin}</p>
      </div>
      <div className="cc-panel">
        <div className="scoreline"><span>{us.nation}</span><b>{record.ourScore}</b></div>
        <div className="scoreline"><span>{them.nation}</span><b>{record.theirScore}</b></div>
      </div>
      <div className="grid2">
        <div className="cc-panel cc-pad">
          <h3>Your performance{record.motm ? ' · Player of the match' : ''}</h3>
          <div className="statgrid" style={{ marginTop: 10 }}>
            {record.bat ? (
              <>
                <div className="statbox"><b>{record.bat.runs}{record.bat.out ? '' : '*'}</b><span>Runs ({record.bat.balls} balls)</span></div>
                <div className="statbox"><b>{sr}</b><span>Strike rate</span></div>
                <div className="statbox"><b>{record.bat.fours}/{record.bat.sixes}</b><span>4s / 6s</span></div>
              </>
            ) : <div className="statbox"><b>-</b><span>Did not bat</span></div>}
            {record.bowl ? (
              <>
                <div className="statbox"><b>{record.bowl.wickets}/{record.bowl.runs}</b><span>Bowling</span></div>
                <div className="statbox"><b>{Math.floor(record.bowl.balls / 6)}.{record.bowl.balls % 6}</b><span>Overs</span></div>
              </>
            ) : null}
          </div>
          {spec.kind === 'quick' && <p className="dim small" style={{ marginTop: 8 }}>Quick match: you controlled the whole team. Figures shown are for your own player.</p>}
        </div>
        <div className="cc-panel cc-pad">
          <h3>Career update</h3>
          {spec.kind === 'career' ? (
            <div className="statgrid" style={{ marginTop: 10 }}>
              <Delta label="Reputation" a={before.reputation} b={career.reputation} />
              <Delta label="Form" a={before.confidence} b={career.confidence} />
              <Delta label="Earnings" a={before.money} b={career.money} unit="₹" />
            </div>
          ) : <p className="dim" style={{ marginTop: 8 }}>{spec.kind === 'exhibition' ? 'Exhibition match: your career stats are unchanged.' : 'Quick match: your career is unchanged.'}</p>}
        </div>
      </div>
      {news && (
        <div className="cc-panel">
          <article className="news-item">
            <span className={`cc-tag ${news.tone === 'positive' ? 'green' : news.tone === 'negative' ? 'red' : ''}`}>In the papers</span>
            <h2 style={{ marginTop: 8 }}>{news.headline}</h2>
            <div className="by">{news.outlet} · {news.author}</div>
            <p>{news.body}</p>
          </article>
        </div>
      )}
      {next && (
        <div className="cc-panel cc-pad alert">
          <h3>What happens next</h3>
          <h2 style={{ marginTop: 6 }}>{next.title}</h2>
          <p className="dim">{next.detail}</p>
        </div>
      )}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {next ? <button className="cc-btn big" onClick={() => onEvent(next.eventId!)}>Continue the story</button> : null}
        <button className={`cc-btn big ${next ? 'ghost' : ''}`} onClick={onContinue}>Home</button>
      </div>
    </div>
  );
}
