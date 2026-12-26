export const metadata = { title: 'Privacy' };

export default function Privacy() {
  const contact = process.env.CONTACT_EMAIL;
  return (
    <section className="card prose">
      <h1>Privacy</h1>
      <p className="muted">Last updated 1 December 2026</p>

      <h2>What we keep</h2>
      <ul>
        <li>Your username, display name and, if you add one, your email address.</li>
        <li>Your password, stored only in scrambled (hashed) form. Nobody can read it, including us.</li>
        <li>The results you post, including the text you paste, and any screenshots you attach. Screenshots are deleted after 30 days.</li>
        <li>Your friends, leagues, chat messages, reactions, duels and notifications.</li>
        <li>If you switch on notifications, an address your browser gives us for sending them to that device.</li>
      </ul>

      <h2>Who can see it</h2>
      <ul>
        <li>Your email address is never shown to other players. It&apos;s used only for password reset links and messages about your account. The person who runs the site can see it, to help with account problems.</li>
        <li>Players in your leagues see the results you post there and your chat messages.</li>
        <li>Your stats page is visible to your friends and the players in your private leagues by default (accounts made before 26 December 2026 start on friends only). You can make it public, friends only or private in your stats page settings.</li>
        <li>New players join The Krillion Open, a league of up to 100 players from across the site, when they sign up (while it has room). Its players see the display name and results you post in its games. You can leave it at any time from the league&apos;s page.</li>
      </ul>

      <h2>Visit counts</h2>
      <p>We count page visits with Vercel Web Analytics, so we can see which pages people reach. It uses no cookies and doesn&apos;t identify you: it records the page, the site you came from, and your country and type of device.</p>

      <h2>What we don&apos;t do</h2>
      <p>We don&apos;t sell your information, show ads, or share it with anyone except the services that run the site: hosting, the database, and the email service that delivers reset links.</p>

      <h2>Deleting your account</h2>
      <p>You can delete your account in Settings. That permanently removes your account, results, messages, friendships and screenshots.</p>

      {contact && (
        <>
          <h2>Questions</h2>
          <p>Email <a href={`mailto:${contact}`}>{contact}</a>.</p>
        </>
      )}
    </section>
  );
}
