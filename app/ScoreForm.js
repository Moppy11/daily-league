import { submitScore } from './actions';
import PasteBox from './PasteBox';
import Submit from './Submit';
import ProofScoreForm from './ProofScoreForm';
import { manualHint } from '@/lib/games';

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

