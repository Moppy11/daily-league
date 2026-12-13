import { ImageResponse } from 'next/og';
import { findLeague, inviteDetails, gameLine } from './invite';

// The picture shown when an invite link is dropped into WhatsApp, iMessage or Discord:
// who invited you, to which league, who's in it and what they play.
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'An invite to a Daily League';

const COLOURS = ['#7b80f2', '#f2a65a', '#4cc49a', '#ef6b8a', '#5ab8f2', '#c58af2', '#f2d25a', '#8a94a6'];

export default async function Image({ params }) {
  const { code } = await params;
  const league = await findLeague(code);
  const { people, gameInfo } = league ? await inviteDetails(league.id) : { people: [], gameInfo: [] };
  const players = league ? Number(league.players) : 0;
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        padding: '64px 72px', color: '#fff', background: 'linear-gradient(135deg, #2b2f8f 0%, #494fdf 55%, #7b80f2 100%)', fontFamily: 'sans-serif' }}>
        <div style={{ display: 'flex', flexDirection: 'column' }}>
          <div style={{ fontSize: 34, opacity: 0.85 }}>{league ? `${league.owner} invited you to` : 'Daily League'}</div>
          <div style={{ fontSize: league && league.name.length > 22 ? 76 : 96, fontWeight: 800, lineHeight: 1.05, marginTop: 12 }}>
            {league ? league.name : 'Invite not found'}
          </div>
          {league && (
            <div style={{ fontSize: 36, marginTop: 22, opacity: 0.92 }}>
              {`${players} player${players === 1 ? '' : 's'}${gameInfo.length ? ` · ${gameLine(gameInfo)}` : ''}`}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex' }}>
            {people.slice(0, 6).map((p, i) => (
              <div key={i} style={{ width: 84, height: 84, borderRadius: 42, marginRight: -14, display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontSize: 40, fontWeight: 700, background: COLOURS[i % COLOURS.length], border: '5px solid #3a3fbf' }}>
                {(p.display_name || '?').trim().charAt(0).toUpperCase()}
              </div>
            ))}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end' }}>
            <div style={{ fontSize: 40, fontWeight: 800 }}>Daily League</div>
            <div style={{ fontSize: 26, opacity: 0.85 }}>Post your daily scores · winner every Sunday</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
