import { submitScore } from './actions';
import PasteBox from './PasteBox';
import Submit from './Submit';
import ProofScoreForm from './ProofScoreForm';

// The form for posting today's result for one game, used on the Today page and on league pages.
// `back` is the page to return to afterwards.
export default function ScoreForm({ g, back = '/' }) {
  if (g.proofRequired) return <ProofScoreForm game={g.id} name={g.name} max={g.max} back={back} />;
  return (
    <form action={submitScore} className="stack">
      <input type="hidden" name="game" value={g.id} />
      <input type="hidden" name="back" value={back} />
      {g.parse ? (
        <>
          <PasteBox placeholder={`Paste your ${g.name} result here`} label={`${g.name} share text`} />
          {!g.pasteOnly && <details>
            <summary>No share text? Enter it by hand</summary>
            <input name="manual" placeholder={manualHint(g)} aria-label={`${g.name} score`} />
          </details>}
        </>
      ) : (
        <input name="manual" required placeholder={manualHint(g)} aria-label={`${g.name} score`} />
      )}
      <Submit className="btn primary small" aria-label={`Post your ${g.name} result`}>Post result</Submit>
    </form>
  );
}

function manualHint(g) {
  if (g.type === 'guesses') return `Guesses (1–${g.max}, or X)`;
  if (g.type === 'time') return 'Time, e.g. 1:23';
  if (g.type === 'factor') return 'Score, e.g. 14.1';
  if (g.type === 'par') return 'Score to par, e.g. -3, E or +2';
  if (g.type === 'points') return `Score (0–${g.max})`;
  if (g.type === 'stars') return `Stars (0–${g.max}, or X)`;
  return `Score (${g.unit})`;
}
