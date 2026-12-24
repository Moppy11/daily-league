import pg from 'pg';
import { createHash } from 'node:crypto';

// Return DATE as 'YYYY-MM-DD' strings, NUMERIC and BIGINT as numbers.
pg.types.setTypeParser(1082, (v) => v);
pg.types.setTypeParser(1700, (v) => parseFloat(v));
pg.types.setTypeParser(20, (v) => parseInt(v, 10));

const SCHEMA = `
create table if not exists users (
  id serial primary key,
  username text unique not null,
  display_name text not null,
  pass_hash text not null,
  created_at timestamptz not null default now()
);
alter table users add column if not exists stats_visibility text not null default 'friends';
-- New players share their stats page with league-mates as well as friends (existing players keep their choice).
alter table users alter column stats_visibility set default 'mates';
create table if not exists sessions (
  token text primary key,
  user_id int not null references users(id) on delete cascade,
  expires timestamptz not null
);
create table if not exists custom_games (
  id serial primary key,
  name text not null,
  url text,
  higher_better boolean not null default false,
  unit text not null default 'pts',
  created_by int not null references users(id) on delete cascade
);
create table if not exists user_games (
  user_id int not null references users(id) on delete cascade,
  game_id text not null,
  primary key (user_id, game_id)
);
create table if not exists friendships (
  user_id int not null references users(id) on delete cascade,
  friend_id int not null references users(id) on delete cascade,
  status text not null default 'pending',
  primary key (user_id, friend_id)
);
create table if not exists leagues (
  id serial primary key,
  name text not null,
  code text unique not null,
  owner_id int not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists league_members (
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create table if not exists league_games (
  league_id int not null references leagues(id) on delete cascade,
  game_id text not null,
  primary key (league_id, game_id)
);
create table if not exists league_invites (
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  invited_by int not null references users(id) on delete cascade,
  primary key (league_id, user_id)
);
create table if not exists scores (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  game_id text not null,
  play_date date not null,
  score numeric not null,
  puzzle_no int,
  detail text,
  raw text,
  manual boolean not null default false,
  flagged boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, game_id, play_date)
);
create index if not exists scores_game_date on scores (game_id, play_date);
alter table league_members add column if not exists chat_seen_id int not null default 0;
create table if not exists league_messages (
  id serial primary key,
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  kind text not null default 'chat',
  body text not null default '',
  game_id text,
  status text,
  created_at timestamptz not null default now()
);
create index if not exists league_messages_league on league_messages (league_id, id);
create table if not exists notifications (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  kind text not null,
  body text not null,
  link text not null default '/',
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index if not exists notifications_user on notifications (user_id, id);
alter table users add column if not exists recovery_hash text;
alter table leagues add column if not exists is_public boolean not null default false;
alter table leagues add column if not exists drop_worst boolean not null default false;
alter table leagues add column if not exists daily_cap int;
alter table league_games add column if not exists weight int not null default 1;
create table if not exists score_flags (
  score_id int not null references scores(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  primary key (score_id, user_id)
);
alter table score_flags add column if not exists league_id int references leagues(id) on delete cascade;
create table if not exists league_exclusions (
  league_id int not null references leagues(id) on delete cascade,
  score_id int not null references scores(id) on delete cascade,
  primary key (league_id, score_id)
);
create table if not exists duels (
  id serial primary key,
  challenger_id int not null references users(id) on delete cascade,
  opponent_id int not null references users(id) on delete cascade,
  game_id text not null,
  week_start date not null,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);
create table if not exists blocks (
  user_id int not null references users(id) on delete cascade,
  blocked_id int not null references users(id) on delete cascade,
  primary key (user_id, blocked_id)
);
create table if not exists message_reports (
  message_id int not null references league_messages(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  primary key (message_id, user_id)
);
create table if not exists push_subs (
  endpoint text primary key,
  user_id int not null references users(id) on delete cascade,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
create table if not exists app_settings (key text primary key, value text not null);
create table if not exists proofs (
  score_id int primary key references scores(id) on delete cascade,
  mime text not null,
  data bytea not null,
  created_at timestamptz not null default now()
);
create unique index if not exists league_recap_once on league_messages (league_id, game_id) where kind = 'recap';
alter table users add column if not exists email text;
alter table users add column if not exists tz text;
alter table users add column if not exists tz_set_at timestamptz;
create table if not exists league_bans (
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (league_id, user_id)
);
create unique index if not exists users_email on users (lower(email)) where email is not null;
create table if not exists password_resets (
  token_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  expires timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now()
);
-- The day (in the player's own time zone) they joined a league; results from that day on count there.
alter table league_members add column if not exists joined_on date;
-- Size It Up moved from dated shares to numbered ones (#98 = 2026-11-15); renumber results saved the old way.
-- One-off renumbering of early Size It Up results; dated so real puzzle numbers past 2000 (about 2031) are never touched.
update scores set puzzle_no = puzzle_no - 2412 where game_id = 'size-it-up' and puzzle_no > 2000 and play_date < '2027-01-01';
-- Game changes wait for the next day: a game counts for results on or after added_on and before removed_on.
alter table league_games add column if not exists added_on date;
alter table league_games add column if not exists removed_on date;
-- Earlier stretches a league game counted for, kept when it is brought back after a break, so results
-- from those stretches still count for the league (records, past tables).
create table if not exists league_game_history (
  league_id int not null references leagues(id) on delete cascade,
  game_id text not null,
  added_on date,
  removed_on date not null
);
create index if not exists league_game_history_league on league_game_history (league_id);
-- League games a player has turned off on the Games page, so they stay off their Today page.
create table if not exists hidden_games (
  user_id int not null references users(id) on delete cascade,
  game_id text not null,
  primary key (user_id, game_id)
);
-- Admin penalties after a removed result: a one-day ban from a game, or points taken off on a day.
create table if not exists league_penalties (
  id serial primary key,
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  game_id text not null,
  score_id int references scores(id) on delete set null,
  kind text not null check (kind in ('none', 'ban', 'points', 'last')),
  on_date date not null,
  points int not null default 0,
  reason text,
  created_by int references users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists league_penalties_league on league_penalties (league_id, on_date);
-- 'last': the result stays but ranks below everyone else that day (added later, so older databases get the new rule).
alter table league_penalties drop constraint if exists league_penalties_kind_check;
alter table league_penalties add constraint league_penalties_kind_check check (kind in ('none', 'ban', 'points', 'last'));
-- League records broken (best or worst ever result in a game), pop-ups waiting for each player, and laughs.
create table if not exists record_events (
  id serial primary key,
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  game_id text not null,
  score_id int references scores(id) on delete cascade,
  kind text not null check (kind in ('best', 'worst')),
  score numeric not null,
  prev_score numeric,
  prev_name text,
  play_date date not null,
  created_at timestamptz not null default now(),
  unique (league_id, score_id, kind)
);
create table if not exists moments (
  id serial primary key,
  user_id int not null references users(id) on delete cascade,
  kind text not null,
  body text not null,
  event_id int references record_events(id) on delete cascade,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists moments_unseen on moments (user_id) where seen_at is null;
create table if not exists record_laughs (
  event_id int not null references record_events(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
-- The weekly games vote (Friday to Sunday): nominations, one yes/no vote per player per game, applied once.
create table if not exists vote_nominations (
  league_id int not null references leagues(id) on delete cascade,
  week date not null,
  game_id text not null,
  user_id int not null references users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (league_id, week, game_id)
);
create table if not exists game_votes (
  league_id int not null references leagues(id) on delete cascade,
  week date not null,
  game_id text not null,
  user_id int not null references users(id) on delete cascade,
  vote boolean not null,
  created_at timestamptz not null default now(),
  primary key (league_id, week, game_id, user_id)
);
create table if not exists vote_results (
  league_id int not null references leagues(id) on delete cascade,
  week date not null,
  applied_at timestamptz not null default now(),
  primary key (league_id, week)
);
alter table vote_results add column if not exists tied text[];
alter table vote_results add column if not exists slots int;
create table if not exists vote_overrides (
  league_id int not null references leagues(id) on delete cascade,
  week date not null,
  game_id text not null,
  decision text not null check (decision in ('in', 'out')),
  primary key (league_id, week, game_id)
);
create table if not exists vote_prompt_seen (
  user_id int not null references users(id) on delete cascade,
  league_id int not null references leagues(id) on delete cascade,
  day date not null,
  primary key (user_id, league_id, day)
);
-- Handicap: on by default; the admin picks which table names the weekly winner, and can set a player's head start.
alter table leagues add column if not exists handicap_on boolean not null default true;
alter table leagues add column if not exists winner_table text not null default 'scratch';
create table if not exists league_handicaps (
  league_id int not null references leagues(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  weekly int not null,
  from_week date not null,
  primary key (league_id, user_id)
);
-- weekly = how many points behind the player starts each week (0 to 500)
alter table league_handicaps drop constraint if exists league_handicaps_weekly_check;
alter table league_handicaps add constraint league_handicaps_weekly_check check (weekly between 0 and 500);
-- One-off pop-ups a player has closed (announcements, a league's handicap intro), by key.
create table if not exists user_flags (
  user_id int not null references users(id) on delete cascade,
  key text not null,
  seen_at timestamptz not null default now(),
  primary key (user_id, key)
);
-- The weekly recap shows once per player per league per week; dismissing it writes a row here.
create table if not exists recap_seen (
  user_id int not null references users(id) on delete cascade,
  league_id int not null references leagues(id) on delete cascade,
  week date not null,
  primary key (user_id, league_id, week)
);
update league_members set joined_on = (joined_at at time zone 'UTC')::date where joined_on is null;
-- The site-wide open league everyone joins when they sign up, so a new player has people to rank against straight away.
alter table leagues add column if not exists is_open boolean not null default false;
-- Practice players in the open league (see lib/bots.js).
alter table users add column if not exists is_bot boolean not null default false;
create unique index if not exists leagues_one_open on leagues (is_open) where is_open;
create table if not exists badge_announced (
  user_id int not null references users(id) on delete cascade,
  badge_id text not null,
  at timestamptz not null default now(),
  primary key (user_id, badge_id)
);
create table if not exists reactions (
  score_id int not null references scores(id) on delete cascade,
  user_id int not null references users(id) on delete cascade,
  emoji text not null,
  primary key (score_id, user_id, emoji)
);
-- Lookups by player (every page load reads the player's leagues, invites and friend requests).
create index if not exists league_members_user on league_members (user_id);
create index if not exists league_invites_user on league_invites (user_id);
create index if not exists friendships_friend on friendships (friend_id, status);
create index if not exists scores_user_date on scores (user_id, play_date);
create index if not exists scores_date on scores (play_date);
create index if not exists notifications_created on notifications (created_at);
create index if not exists sessions_user on sessions (user_id);
create index if not exists push_subs_user on push_subs (user_id);
-- Attempts at logging in, signing up and resetting passwords, so repeated guessing can be slowed down.
create table if not exists auth_attempts (
  key text not null,
  at timestamptz not null default now()
);
create index if not exists auth_attempts_key on auth_attempts (key, at);
-- One-use passes that carry a login from an old address to the new one (see middleware.js).
create table if not exists login_handoffs (
  token_hash text primary key,
  user_id int not null references users(id) on delete cascade,
  next text not null,
  expires timestamptz not null
);
-- The address a phone turned notifications on from (blank for ones from before this was kept).
alter table push_subs add column if not exists host text;
-- Which version of this schema the database already has, so a cold start only runs it when it has changed.
create table if not exists schema_version (hash text primary key, applied_at timestamptz not null default now());
`;

const g = globalThis;

function getPool() {
  if (!g.__dlPool) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error('DATABASE_URL is not set');
    const local = /localhost|127\.0\.0\.1/.test(url);
    g.__dlPool = new pg.Pool({
      connectionString: url,
      ssl: local ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return g.__dlPool;
}

const SCHEMA_HASH = createHash('sha256').update(SCHEMA).digest('hex').slice(0, 16);

// Run the schema once per version: a cold start with an up-to-date database is one cheap select, instead of
// re-running every statement (some of which lock or scan whole tables).
async function initializeSchema(pool) {
  const done = await pool.query('select 1 from schema_version where hash = $1', [SCHEMA_HASH]).then((r) => r.rowCount > 0, () => false);
  if (done) return;
  const client = await pool.connect();
  try {
    await client.query('begin');
    // Multiple server instances can start up against the same empty database.
    await client.query('select pg_advisory_xact_lock(194662611, 1)');
    await client.query(SCHEMA);
    await client.query('insert into schema_version (hash) values ($1) on conflict do nothing', [SCHEMA_HASH]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function q(text, params = []) {
  const pool = getPool();
  g.__dlReady ??= initializeSchema(pool).catch((error) => {
    g.__dlReady = undefined;
    throw error;
  });
  await g.__dlReady;
  const res = await pool.query(text, params);
  return res.rows;
}

export async function q1(text, params = []) {
  return (await q(text, params))[0] ?? null;
}
