import { ChevronDown } from 'lucide-react'
import { Card } from '../components/ui'
import { DUAS, GROUPS, type Dua, type DuaGroup } from './duas'

/** Duas to read. Those after a prayer are in the list that is ticked. */
export function DuaList() {
  return (
    <>
      {(Object.keys(GROUPS) as DuaGroup[]).map((group) => (
        <Card key={group} title={GROUPS[group]}>
          <div className="months duas">
            {(DUAS[group] as Dua[]).map((dua) => (
              <details key={dua.id}>
                <summary>
                  <span>
                    <strong>{dua.title}</strong>
                    <span className="muted">{[dua.note?.length && dua.note.length < 30 && dua.note, dua.times && `${dua.times} times`].filter(Boolean).join(', ') || dua.sound.split(/[,.]/)[0]}</span>
                  </span>
                  <ChevronDown aria-hidden="true" />
                </summary>
                <DuaText dua={dua} />
              </details>
            ))}
          </div>
        </Card>
      ))}
      <p className="after-list muted">The Arabic text of the Quran is from tanzil.net. The meanings are in our own words and only help to understand. Ask a scholar about anything you are not sure of.</p>
    </>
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
