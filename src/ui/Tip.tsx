// A one-time tip the first time you open a tool. "Got it" hides it for good.
import { useState } from 'react';
import { Lightbulb, X } from 'lucide-react';
import { tipFor } from '../assistant/manual';

const seen = (id: string) => { try { return localStorage.getItem(`tip.${id}`) === '1'; } catch { return true; } };

export function FirstTip({ tracker }: { tracker: string }) {
  const topic = tipFor(tracker);
  const [hidden, setHidden] = useState(() => !topic?.tip || seen(tracker));
  if (hidden || !topic?.tip) return null;
  const dismiss = () => { try { localStorage.setItem(`tip.${tracker}`, '1'); } catch { /* */ } setHidden(true); };
  return (
    <div role="note" className="mb-3 flex items-start gap-2.5 rounded-2xl border-2 border-accent/30 bg-accent/10 px-3 py-2.5 text-sm">
      <Lightbulb size={18} className="text-accent shrink-0 mt-0.5" />
      <p className="flex-1">{topic.tip} <span className="text-muted">Ask the assistant “how do I…” any time.</span></p>
      <button type="button" onClick={dismiss} aria-label="Got it, hide this tip" className="h-8 w-8 -m-1 grid place-items-center rounded-full text-muted hover:bg-surface2"><X size={16} /></button>
    </div>
  );
}
