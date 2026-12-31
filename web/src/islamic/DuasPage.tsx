import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Segments } from '../components/Tabs'
import { Card } from '../components/ui'
import { DHIKR, DUAS, GROUPS, type Dua, type DuaGroup } from './duas'

export function DuasPage() {
  const [group, setGroup] = useState<DuaGroup>('after')
  const duas: Dua[] = DUAS[group]
  return (
    <div className="stack">
      <Segments label="Which duas" options={GROUPS} value={group} onChange={setGroup} />
      <Card title={GROUPS[group]}>
        <p className="muted card-line">{group === 'after' ? 'In the order in which they can be said. Tap one to read it.' : 'Tap one to read it.'}</p>
        <div className="months duas" key={group}>
          {duas.map((dua, index) => (
            <details key={dua.id} open={index === 0}>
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
      <p className="after-list muted">The Arabic text of the Quran is from tanzil.net. The meanings are in our own words and only help to understand. Ask a scholar about anything you are not sure of.</p>
    </div>
  )
}

function DuaText({ dua }: { dua: Dua }) {
  const counted = dua.times && DHIKR.find((item) => item.name === dua.sound)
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
      {counted && (
        <Link className="button" to={`/islamic/tasbih?dhikr=${encodeURIComponent(counted.name)}`}>
          Count this
        </Link>
      )}
    </div>
  )
}
