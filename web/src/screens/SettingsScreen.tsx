// Dashboard → Settings (Helpdesk ICs only): who has crew access. One name box does both: people who already use the
// app are listed under it to add with a tap, and anyone else gets an invite link.
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Team, TeamInvite } from '../../../shared/api.ts';
import type { Api, ApiResult } from '../api.ts';
import { Message } from '../components/Shell.tsx';
import { T } from '../copy.ts';
import { dayText } from '../dates.ts';

const Spin = () => <span class="spin-sm" aria-hidden="true" />;
const MAX_MATCHES = 5;

/** Telegram's "choose a chat" page with the message and link filled in. */
export const shareUrl = (invite: Pick<TeamInvite, 'name' | 'url'>): string =>
  `https://t.me/share/url?url=${encodeURIComponent(invite.url)}&text=${encodeURIComponent(T.inviteText(invite.name))}`;

export function SettingsScreen({ api, onOpenChat }: { api: Api; onOpenChat: (url: string) => void }) {
  const [team, setTeam] = useState<Team | null>(null);
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState('');
  /** The button that is working, and the one that needs a second tap. */
  const [busy, setBusy] = useState('');
  const [armed, setArmed] = useState('');
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [copied, setCopied] = useState('');

  const load = useCallback(
    () =>
      api.call('crew.team', {}).then((r) => {
        if (r.kind === 'ok') setTeam(r.data);
        setFailed(r.kind !== 'ok');
      }),
    [api],
  );
  useEffect(() => void load(), [load]);

  const act = async <D,>(key: string, call: () => Promise<ApiResult<D>>, said: string) => {
    setBusy(key);
    setArmed('');
    setError('');
    setDone('');
    const r = await call();
    if (r.kind === 'ok') {
      setName('');
      setDone(said);
      await load();
    } else setError(r.message || T.unreachableHint);
    setBusy('');
  };
  /** The first tap asks; the second does it. */
  const twice = (key: string, go: () => Promise<void>) => () => (armed === key ? void go() : setArmed(key));

  const copy = async (i: TeamInvite) => {
    try {
      await navigator.clipboard.writeText(i.url);
      setCopied(i.id);
    } catch {
      setError(T.copyFailed);
    }
  };

  if (!team) {
    if (failed) return <Message icon="📡" title={T.unreachableTitle} hint={T.unreachableHint} />;
    return (
      <div class="pad dash" aria-busy="true" data-screen="settings">
        <h1 class="h-anton">{T.settings}</h1>
        <span class="sk sk-tileb" />
      </div>
    );
  }

  const typed = name.trim();
  const needle = typed.toLowerCase();
  const matches = needle.length < 2 ? [] : team.others.filter((o) => o.name.toLowerCase().includes(needle) || o.cg.toLowerCase().includes(needle));

  return (
    <div class="pad dash" data-screen="settings">
      <h1 class="h-anton">{T.settings}</h1>

      <section aria-labelledby="s-add">
        <h2 class="dh2" id="s-add">
          {T.addCrew}
        </h2>
        <div class="dcard set-card">
          <input
            class="search"
            type="text"
            maxLength={40}
            autocomplete="off"
            value={name}
            placeholder={T.crewNamePlaceholder}
            aria-label={T.crewNamePlaceholder}
            onInput={(e) => {
              setName((e.currentTarget as HTMLInputElement).value);
              setArmed('');
              setDone('');
              setError('');
            }}
          />
          {matches.length > 0 && (
            <>
              <p class="dsub">{T.usesTheApp}</p>
              <ul class="set-list">
                {matches.slice(0, MAX_MATCHES).map((o) => (
                  <li key={o.id}>
                    <span class="dmain">
                      <b>{o.name}</b>
                      {o.cg && <span class="dsub">{o.cg}</span>}
                    </span>
                    <button
                      type="button"
                      class={`btn2 sm good${armed === o.id ? ' armed-ok' : ''}`}
                      aria-label={armed === o.id ? T.confirmAddName(o.name) : T.addName(o.name)}
                      disabled={busy !== ''}
                      aria-busy={busy === o.id}
                      onClick={twice(o.id, () => act(o.id, () => api.call('crew.add', { id: o.id }), T.nowCrew(o.name)))}
                    >
                      {busy === o.id ? <Spin /> : armed === o.id ? T.tapAgain : T.add}
                    </button>
                  </li>
                ))}
              </ul>
              {matches.length > MAX_MATCHES && <p class="dsub">{T.moreMatches(matches.length - MAX_MATCHES)}</p>}
            </>
          )}
          {typed && (
            <button
              type="button"
              class="btn2 sm"
              disabled={busy !== ''}
              aria-busy={busy === 'invite'}
              onClick={() => void act('invite', () => api.call('crew.invite', { name: typed }), T.linkReady)}
            >
              {busy === 'invite' ? <Spin /> : <span aria-hidden="true">🔗</span>} {T.makeLink(typed)}
            </button>
          )}
          {!typed && <p class="dsub">{T.addCrewHint}</p>}
        </div>
        {done && (
          <p class="resolved ok" role="status">
            ✅ {done}
          </p>
        )}
        {error && (
          <p class="form-err" role="alert">
            {error}
          </p>
        )}
      </section>

      {team.invites.length > 0 && (
        <section aria-labelledby="s-invites">
          <h2 class="dh2" id="s-invites">
            {T.invited} <span class="cnt">{team.invites.length}</span>
          </h2>
          <ul class="dlist">
            {team.invites.map((i) => (
              <li key={i.id} class="dcard set-card">
                <span class="dmain">
                  <b>{i.name}</b>
                  <span class="dsub">{T.linkUntil(dayText(i.until))}</span>
                </span>
                <button type="button" class="btn2 sm" onClick={() => onOpenChat(shareUrl(i))}>
                  <span aria-hidden="true">✈️</span> {T.sendInvite}
                </button>
                <div class="check-acts">
                  <button type="button" class="btn2 sm" onClick={() => void copy(i)}>
                    {copied === i.id ? `✅ ${T.copied}` : T.copyLink}
                  </button>
                  <button
                    type="button"
                    class={`btn2 sm bad${armed === i.id ? ' armed' : ''}`}
                    disabled={busy !== ''}
                    aria-busy={busy === i.id}
                    onClick={twice(i.id, () => act(i.id, () => api.call('crew.remove', { id: i.id }), T.linkOff))}
                  >
                    {busy === i.id ? <Spin /> : armed === i.id ? T.tapAgain : T.takeBack}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="s-crew">
        <h2 class="dh2" id="s-crew">
          {T.crewList} <span class="cnt">{team.crew.length}</span>
        </h2>
        <ul class="dcard set-card set-list">
          {team.crew.map((p) => (
            <li key={p.id}>
              <span class="dmain">
                <b>
                  {p.name}
                  {p.me && ` (${T.you})`}
                </b>
              </span>
              {p.role === 'ic' ? (
                <span class="st sm">IC</span>
              ) : (
                <button
                  type="button"
                  class={`btn2 sm bad${armed === p.id ? ' armed' : ''}`}
                  aria-label={armed === p.id ? T.confirmRemoveName(p.name) : T.removeName(p.name)}
                  disabled={busy !== ''}
                  aria-busy={busy === p.id}
                  onClick={twice(p.id, () => act(p.id, () => api.call('crew.remove', { id: p.id }), T.notCrewNow(p.name)))}
                >
                  {busy === p.id ? <Spin /> : armed === p.id ? T.tapAgain : T.remove}
                </button>
              )}
            </li>
          ))}
        </ul>
        <p class="dsub set-hint">{T.icHint}</p>
      </section>
    </div>
  );
}
