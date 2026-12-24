// Crew help (Dashboard → Help): picture guides and common questions, with one search over both. The words are in
// help.ts. A guide shows one short line and a picture per step; "More" opens the detail.
import { useEffect, useRef } from 'preact/hooks';
import { T } from '../copy.ts';
import { GUIDES, PICS, QUESTIONS, guideText, matches, questionText, type Guide, type GuideId, type Pic } from '../help.ts';

const PIC_WIDTH = 390;

function Picture({ pic, eager }: { pic: Pic; eager: boolean }) {
  const [height, alt] = PICS[pic];
  return <img class="gs-pic" src={`${import.meta.env.BASE_URL}guide/${pic}.webp`} alt={alt} width={PIC_WIDTH} height={height} loading={eager ? 'eager' : 'lazy'} decoding="async" />;
}

export type HelpTab = 'guides' | 'questions';

export function HelpScreen({
  q,
  tab,
  onQuery,
  onTab,
  onGuide,
}: {
  q: string;
  tab: HelpTab;
  onQuery: (q: string) => void;
  onTab: (tab: HelpTab) => void;
  onGuide: (id: GuideId) => void;
}) {
  const search = q.trim();
  const guides = GUIDES.filter((g) => matches(guideText(g), search));
  const groups = QUESTIONS.map((g) => ({ ...g, items: g.items.filter((i) => matches(questionText(i), search)) })).filter((g) => g.items.length > 0);
  // While searching, answers come first: a question is the quicker read.
  const guideList = guides.length > 0 && (
    <section key="guides">
      {search && <h2 class="dh2">{T.helpGuides}</h2>}
      <ul class="glist">
        {guides.map((g) => (
          <li key={g.id}>
            <button type="button" class="grow" onClick={() => onGuide(g.id)}>
              <span class="help-ic" aria-hidden="true">
                {g.icon}
              </span>
              <span class="dmain">
                <b>{g.title}</b>
                <span class="dsub">{T.nSteps(g.steps.length)}</span>
              </span>
              <span class="grow-go" aria-hidden="true">
                ›
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
  const answers = groups.map((g) => (
    <section key={g.title}>
      <h2 class="dh2">{g.title}</h2>
      <div class="faq">
        {g.items.map((i) => (
          <details key={i.q}>
            <summary>{i.q}</summary>
            <p>{i.a}</p>
            {i.guide && (
              <button type="button" class="btn2 sm" onClick={() => onGuide(i.guide!)}>
                {T.showMeHow}
              </button>
            )}
          </details>
        ))}
      </div>
    </section>
  ));
  return (
    <div class="pad dash" data-screen="help">
      <h1 class="h-anton">{T.help}</h1>
      <div class="searchrow">
        <input class="search" type="search" value={q} placeholder={T.searchHelp} aria-label={T.searchHelp} onInput={(e) => onQuery((e.currentTarget as HTMLInputElement).value)} />
      </div>
      {!search && (
        <div class="seg" role="tablist" aria-label={T.help}>
          {(['guides', 'questions'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => onTab(t)}>
              {t === 'guides' ? T.helpGuides : T.helpQuestions}
            </button>
          ))}
        </div>
      )}
      {search ? [...answers, guideList] : tab === 'guides' ? guideList : answers}
      {guides.length === 0 && groups.length === 0 && (
        <div class="dempty" role="status">
          <p>{T.noHelp}</p>
          <button type="button" class="linkbtn" onClick={() => onQuery('')}>
            {T.clearHelp}
          </button>
        </div>
      )}
    </div>
  );
}

export function GuideScreen({ guide }: { guide: Guide }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <div class="pad dash" data-screen="guide">
      <h1 class="h-anton" tabIndex={-1} ref={heading}>
        {guide.title}
      </h1>
      <ol class="gsteps">
        {guide.steps.map((s, i) => (
          <li key={i} class="gs">
            <h2>
              <span class="gs-n" aria-hidden="true">
                {i + 1}
              </span>
              {s.text}
            </h2>
            <Picture pic={s.pic} eager={i < 2} />
            {s.more && (
              <details>
                <summary>{T.more}</summary>
                {s.more.map((m) => (
                  <p key={m}>{m}</p>
                ))}
              </details>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}
