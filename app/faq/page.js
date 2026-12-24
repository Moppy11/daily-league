import Link from 'next/link';
import { GAMES } from '@/lib/games';

export const metadata = {
  title: 'FAQ',
  description: 'How Daily League works: posting daily game results, league scoring, handicaps, and the games it supports.',
};

const contact = process.env.CONTACT_EMAIL;

export default function Faq() {
  const QA = [
    ['What is Daily League?',
      <>A place to keep score of the daily games you already play with friends, like Krillion, Connections or Daily Holes. Paste your result, and your league&apos;s tables, records and weekly winner update for you.</>],
    ['Is it free?', <>Yes. There&apos;s no app to download and no ads.</>],
    ['Which games work?',
      <>{GAMES.length} so far: {GAMES.map((g) => g.name).join(', ')}. <Link href="/#games">See them all</Link>.</>],
    ['Can I add a game that isn’t listed?',
      <>Yes. On the <Link href="/games">Games</Link> page, add it with a name and whether lower or higher scores win. You type those scores in by hand, and you can add the game to any league you run.</>],
    ['How do I post a score?',
      <>Finish the game, tap its share button, and paste the text on your Today page. Daily League works out which game and puzzle it is. Each game can be posted once a day, and results are locked once posted.</>],
    ['How does scoring work?',
      <>Each day, everyone in a league who played a game is ranked on it. 1st gets 10 points, 2nd 7, 3rd 5, 4th 4, 5th 3, 6th 2, and anyone else who played gets 1. Ties share the better place. Points add up over the week, and the top of the table wins the week. A league admin can make some games count double, or only count each player&apos;s best few results a day.</>],
    ['What’s the handicap?',
      <>If a league turns it on, each player starts the week on a score based on how they&apos;ve been doing lately, so stronger players start a few points behind. It gives everyone a chance. The league decides whether the handicap table or the real table picks the weekly winner.</>],
    ['How do I make or join a league?',
      <>Go to <Link href="/leagues">Leagues</Link> to make one, pick up to 10 games, and send your friends the invite link. You can also join public leagues from there. New players start in The Krillion Open, a league of up to 100 players from across the site, which you can leave any time.</>],
    ['Can we change a league’s games?',
      <>Yes. The admin can change them in the league&apos;s settings, or players can vote on next week&apos;s games from Friday to Sunday. Changes start the next day (vote changes start on Monday), and results from before a game was removed still count for records.</>],
    ['How do I stop a game showing on my Today page?',
      <>On the <Link href="/games">Games</Link> page, tap <b>Playing ✓</b> to turn it off. Tap <b>Add</b> to bring it back.</>],
    ['Who can see my results?',
      <>Players in your leagues see the results you post there. Your stats page is visible to friends unless you change it. See the <Link href="/privacy">privacy page</Link> for more.</>],
    ['How do I delete my account?',
      <>In <Link href="/settings">Settings</Link>. It permanently removes your account, results and messages.</>],
  ];
  return (
    <section className="card prose faq">
      <h1>FAQ</h1>
      {QA.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
      <h2>Still stuck?</h2>
      <p>{contact ? <>Email <a href={`mailto:${contact}`}>{contact}</a> and we&apos;ll get back to you.</> : <>If you&apos;re in a league, ask in its chat. Otherwise <Link href="/signup">sign up</Link> and start one: it&apos;s free.</>}</p>
    </section>
  );
}
