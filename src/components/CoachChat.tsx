'use client';

import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { usePhysio } from '@/hooks/usePhysio';
import { AiError, askCoach, type CoachReply } from '@/lib/ai';
import { deviceTimeZone, formatDateTime } from '@/lib/date';
import { errorMessage } from '@/lib/errors';
import { getSupabase } from '@/lib/supabase';
import type { ChatMessage } from '@/lib/types';
import { AiConsent } from './AiConsent';
import { PhotoStrip, usePhotos } from './PhotoPicker';
import { SuggestionList, picked, toPicks, type Pick } from './SuggestionList';
import { ErrorNote } from './ui/Controls';
import { useToast } from './ui/Toast';
import { AlertIcon, CameraIcon, CheckIcon, SendIcon } from './icons';

const STARTERS = [
  'My physio just told me…',
  'How is my pain trending?',
  'What should I ask at my next appointment?',
];

const KEEP = 60;

/** Things the coach pulled out of a message, waiting to be checked and saved. */
interface Offer {
  notes: (CoachReply['notes'][number] & { on: boolean })[];
  picks: Pick[];
  appointment: CoachReply['appointment'];
  appointmentOn: boolean;
}

export function CoachChat() {
  const { user } = useAuth();
  const { profile } = usePhysio();
  const toast = useToast();
  const photos = usePhotos();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState('');
  const [thinking, setThinking] = useState(false);
  const [urgent, setUrgent] = useState(false);
  const [offer, setOffer] = useState<Offer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const consented = Boolean(profile?.ai_consent_at);
  const userId = user!.id;

  useEffect(() => {
    if (!consented) return;
    let live = true;
    void getSupabase()
      .from('physio_chat_messages')
      .select('id, role, body, created_at')
      .order('created_at', { ascending: false })
      .limit(KEEP)
      .then(({ data, error: e }) => {
        if (!live) return;
        if (e) setError(errorMessage(e));
        setMessages(((data ?? []) as ChatMessage[]).reverse());
      });
    return () => {
      live = false;
    };
  }, [consented]);

  // Follow the conversation, but only once there is one.
  const count = messages?.length ?? 0;
  useEffect(() => {
    if (count > 0) end.current?.scrollIntoView({ block: 'end' });
  }, [count, thinking, offer]);

  // Grow the box with what is typed.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [text]);

  if (!consented) return <div className="card p-5"><AiConsent what="Tell the coach what your physio said, and it writes the notes for you. You can ask it questions too." /></div>;

  const send = async () => {
    const said = text.trim();
    const images = photos.photos;
    if (thinking || (!said && images.length === 0)) return;
    setError(null);
    setUrgent(false);
    setOffer(null);
    setThinking(true);

    const body = said || (images.length === 1 ? 'Here is a photo.' : 'Here are some photos.');
    const now = Date.now();
    const mine: ChatMessage = {
      id: `local-${now}`,
      role: 'user',
      body: images.length && said ? `${said}\n(${images.length === 1 ? 'photo' : `${images.length} photos`} attached)` : body,
      created_at: new Date(now).toISOString(),
    };
    const history = (messages ?? []).map(({ role, body: b }) => ({ role, body: b }));
    setMessages((prev) => [...(prev ?? []), mine]);
    setText('');

    try {
      const reply = await askCoach(said, images, history);
      photos.clear();
      const theirs: ChatMessage = {
        id: `local-${now}-reply`,
        role: 'assistant',
        body: reply.reply.slice(0, 12000),
        created_at: new Date(Math.max(Date.now(), now + 1)).toISOString(),
      };
      setMessages((prev) => [...(prev ?? []), theirs]);
      setUrgent(reply.urgent);
      if (reply.notes.length || reply.routines.length || reply.appointment) {
        setOffer({
          notes: reply.notes.map((n) => ({ ...n, on: true })),
          picks: toPicks(reply.routines),
          appointment: reply.appointment,
          appointmentOn: true,
        });
      }
      const { error: e } = await getSupabase()
        .from('physio_chat_messages')
        .insert([mine, theirs].map(({ role, body: b, created_at }) => ({ role, body: b, created_at, user_id: userId })));
      if (e) toast("This chat couldn't be saved, so it won't be here next time.", { tone: 'error' });
    } catch (err) {
      // Put their words back so nothing has to be typed twice.
      setMessages((prev) => (prev ?? []).filter((m) => m.id !== mine.id));
      setText((current) => current || said);
      setUrgent(err instanceof AiError && err.urgent);
      setError(errorMessage(err));
    } finally {
      setThinking(false);
    }
  };

  const clear = async () => {
    if (!window.confirm('Delete this whole chat? Notes and routines you saved stay.')) return;
    const { error: e } = await getSupabase().from('physio_chat_messages').delete().eq('user_id', userId);
    if (e) return setError(errorMessage(e));
    setMessages([]);
    setOffer(null);
    setUrgent(false);
  };

  const empty = messages !== null && messages.length === 0;

  return (
    <div className="pb-28">
      {empty && (
        <div className="space-y-4 py-2">
          <p className="text-[15px] leading-relaxed text-muted">
            Just back from your physio? Tell me everything they said, or send a photo of the sheet. I&rsquo;ll turn it
            into notes and routines for you to check. It&rsquo;s AI, so go with your physio if we disagree.
          </p>
          <div className="flex flex-col items-start gap-2">
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                className="choice text-left"
                onClick={() => {
                  setText(s.endsWith('…') ? `${s.slice(0, -1)} ` : s);
                  box.current?.focus();
                }}
              >
                {s}
              </button>
            ))}
          </div>
        </div>
      )}

      <ol className="space-y-3" aria-live="polite">
        {messages?.map((m) => (
          <li key={m.id} className={m.role === 'user' ? 'flex justify-end' : ''}>
            <p
              className={`whitespace-pre-line break-words text-[16px] leading-relaxed ${
                m.role === 'user'
                  ? 'max-w-[85%] rounded-[20px] rounded-br-md bg-accent px-4 py-2.5 text-accent-fg'
                  : 'max-w-[62ch] py-1 text-ink'
              }`}
            >
              <span className="sr-only">{m.role === 'user' ? 'You: ' : 'Coach: '}</span>
              {m.body}
            </p>
          </li>
        ))}
        {thinking && (
          <li className="flex gap-1 py-3" role="status" aria-label="Coach is thinking">
            {[0, 1, 2].map((i) => (
              <span key={i} className="typing-dot h-2 w-2 rounded-full bg-muted" style={{ animationDelay: `${i * 160}ms` }} />
            ))}
          </li>
        )}
      </ol>

      {urgent && (
        <div role="alert" className="mt-4 flex gap-3 rounded-2xl bg-danger-soft p-4 text-danger-soft-fg">
          <AlertIcon className="h-6 w-6 shrink-0" />
          <p className="text-[15px] leading-relaxed">
            <strong className="block">This could need help right now.</strong>
            Stop exercising and tell someone near you. In an emergency call 911. In Ontario, call 811 to talk to a nurse
            any time. If you&rsquo;re thinking about hurting yourself, call or text 988.
          </p>
        </div>
      )}

      {offer && <OfferCard offer={offer} onChange={setOffer} onClose={() => setOffer(null)} />}
      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}
      {!!messages?.length && !thinking && (
        <button type="button" className="btn-ghost -ml-4 mt-2 !text-[14px]" onClick={() => void clear()}>
          Clear chat
        </button>
      )}
      <div ref={end} className="h-4 scroll-mb-44" />

      <form
        className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] z-20 px-4 sm:bottom-5"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {photos.field}
        <div className="glass mx-auto max-w-3xl rounded-[26px] p-1.5">
          {(photos.photos.length > 0 || photos.error) && (
            <div className="px-2.5 pb-2 pt-3">
              <PhotoStrip photos={photos.photos} onRemove={photos.remove} />
              {photos.error && <p className="mt-2 text-[14px] text-danger">{photos.error}</p>}
            </div>
          )}
          <div className="flex items-end gap-1">
            <button
              type="button"
              aria-label="Add a photo"
              disabled={photos.full || photos.reading || thinking}
              onClick={photos.open}
              className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition active:scale-90 disabled:opacity-50"
            >
              <CameraIcon className="h-6 w-6" />
            </button>
            <textarea
              ref={box}
              rows={1}
              aria-label="Message the coach"
              className="max-h-[140px] min-h-[44px] flex-1 resize-none bg-transparent px-1 py-2.5 text-base leading-6 text-ink placeholder:text-muted focus:outline-none"
              value={text}
              maxLength={6000}
              placeholder="What did your physio say?"
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends on a real keyboard; on a phone it is a new line.
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia('(hover: hover)').matches) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button
              type="submit"
              aria-label="Send"
              disabled={thinking || photos.reading || (!text.trim() && photos.photos.length === 0)}
              className="focus-ring flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg transition active:scale-90 disabled:bg-ink/10 disabled:text-muted"
            >
              <SendIcon className="h-5 w-5" strokeWidth={2.4} />
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function OfferCard({ offer, onChange, onClose }: { offer: Offer; onChange: (o: Offer) => void; onClose: () => void }) {
  const { addNotes, addRoutines, saveAppointment } = usePhysio();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const notes = offer.notes.filter((n) => n.on && n.body.trim());
  const drafts = picked(offer.picks);
  const appointment = offer.appointmentOn ? offer.appointment : null;
  const total = notes.length + drafts.length + (appointment ? 1 : 0);

  const save = async () => {
    if (drafts.some((d) => !d.name.trim())) return setError('One of the routines needs a name.');
    setBusy(true);
    setError(null);
    // Untick each part once it is saved, so trying again never saves it twice.
    let left = offer;
    try {
      if (notes.length) {
        await addNotes(notes.map((n) => ({ body: n.body.trim().slice(0, 4000), category: n.category || 'General', is_pinned: n.pinned })));
        onChange((left = { ...left, notes: [] }));
      }
      if (drafts.length) {
        await addRoutines(drafts);
        onChange((left = { ...left, picks: [] }));
      }
      if (appointment) {
        await saveAppointment({
          scheduled_at: new Date(appointment.localTime).toISOString(),
          timezone: deviceTimeZone(),
          location: appointment.location,
        });
      }
      toast('Saved');
      onClose();
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <section className="mt-5 space-y-5 rounded-[22px] bg-accent-soft/60 p-4" aria-label="Check and save">
      <div>
        <h2 className="section-title">Save this?</h2>
        <p className="text-[14px] text-muted">Check it first. Untick anything that&rsquo;s wrong.</p>
      </div>

      {offer.notes.length > 0 && (
        <div>
          <h3 className="mb-2 text-[15px] font-medium text-ink">Notes</h3>
          <ul className="card divide-y divide-line">
            {offer.notes.map((n, i) => {
              const set = (patch: Partial<typeof n>) =>
                onChange({ ...offer, notes: offer.notes.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <li key={i} className="flex items-start gap-3 p-3">
                  <Tick on={n.on} label="Include this note" onClick={() => set({ on: !n.on })} />
                  <textarea
                    aria-label={`Note ${i + 1}`}
                    rows={Math.max(1, Math.ceil(n.body.length / 32))}
                    className={`focus-ring min-w-0 flex-1 resize-none rounded-lg bg-transparent px-1 text-[15px] leading-relaxed text-ink ${n.on ? '' : 'opacity-50'}`}
                    value={n.body}
                    maxLength={4000}
                    onChange={(e) => set({ body: e.target.value })}
                  />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {offer.picks.length > 0 && (
        <div>
          <h3 className="mb-2 text-[15px] font-medium text-ink">Routines</h3>
          <SuggestionList picks={offer.picks} onChange={(picks) => onChange({ ...offer, picks })} />
        </div>
      )}
      {offer.appointment && (
        <div>
          <h3 className="mb-2 text-[15px] font-medium text-ink">Appointment</h3>
          <div className="card flex items-center gap-3 p-3 text-[15px] text-ink">
            <Tick
              on={offer.appointmentOn}
              label="Include this appointment"
              onClick={() => onChange({ ...offer, appointmentOn: !offer.appointmentOn })}
            />
            <span className={offer.appointmentOn ? '' : 'opacity-50'}>
              {formatDateTime(new Date(offer.appointment.localTime).toISOString(), deviceTimeZone())}
              {offer.appointment.location && <span className="block text-muted">{offer.appointment.location}</span>}
            </span>
          </div>
        </div>
      )}

      <ErrorNote>{error}</ErrorNote>
      <div className="flex gap-2">
        <button type="button" className="btn-primary flex-1" disabled={busy || total === 0} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn-ghost" disabled={busy} onClick={onClose}>
          No thanks
        </button>
      </div>
    </section>
  );
}

function Tick({ on, label, onClick }: { on: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={on}
      aria-label={label}
      onClick={onClick}
      className="focus-ring -m-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full"
    >
      <span
        className={`flex h-6 w-6 items-center justify-center rounded-full border-2 transition ${
          on ? 'border-accent bg-accent text-accent-fg' : 'border-faint/50'
        }`}
      >
        {on && <CheckIcon className="h-3.5 w-3.5" />}
      </span>
    </button>
  );
}
