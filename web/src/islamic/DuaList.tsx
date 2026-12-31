import { ChevronDown } from 'lucide-react'
import { FoldCard } from '../components/Phone'
import { DUAS, GROUPS, type Dua, type DuaGroup } from './duas'
import { NEEDS, NEED_NAMES } from './needs'

/** Duas to read, by what they are for. Those after a prayer are in the list that is ticked. */
export function DuaList() {
  return (
    <>
      <div className="stack">
        {(Object.keys(NEED_NAMES) as (keyof typeof NEEDS)[]).map((need) => (
          <Group key={need} title={NEED_NAMES[need]} duas={NEEDS[need]} lang="bn" />
        ))}
        {(Object.keys(GROUPS) as DuaGroup[]).map((group) => (
          <Group key={group} title={GROUPS[group]} duas={DUAS[group]} />
        ))}
      </div>
      <p className="after-list muted">The Arabic text of the Quran is from tanzil.net. The meanings are in our own words and only help to understand. Ask a scholar about anything you are not sure of.</p>
    </>
  )
}

function Group({ title, duas, lang }: { title: string; duas: Dua[]; lang?: string }) {
  return (
    <FoldCard title={title} hint={`${duas.length} duas`}>
      <div className="months duas">
        {duas.map((dua) => (
          <details key={dua.id} lang={lang}>
            <summary>
              <span>
                <strong>{dua.title}</strong>
                <span className="muted">{[dua.note?.length && dua.note.length < 30 && dua.note, dua.times && (lang ? `${dua.times.toLocaleString('bn')} বার` : `${dua.times} times`)].filter(Boolean).join(', ') || dua.sound.split(/[,.।]/)[0]}</span>
              </span>
              <ChevronDown aria-hidden="true" />
            </summary>
            <DuaText dua={dua} />
          </details>
        ))}
      </div>
    </FoldCard>
  )
}

function DuaText({ dua }: { dua: Dua }) {
  return (
    <div className="dua">
      <p className="arabic" lang="ar" dir="rtl">
        {dua.arabic}
      </p>
      <p>
        <em>{dua.sound}</em>
      </p>
      <p>{dua.meaning}</p>
      {dua.note && dua.note.length >= 30 && <p className="muted">{dua.note}</p>}
      <p className="muted">{dua.source}</p>
    </div>
  )
}
